import {GoogleGenAI} from '@google/genai';

const DEFAULT_COOLDOWN_MS = 60_000;
const MAX_COOLDOWN_MS = 60 * 60 * 1000; // 1 hour cap so keys recover periodically

interface KeyState {
  cooldownUntil: number;
}

const keyStates = new Map<string, KeyState>();
const clientCache = new Map<string, GoogleGenAI>();
let roundRobinIndex = 0;
let lastRawSignature = '';

const PLACEHOLDER_KEY_VALUES = new Set([
  'null',
  'none',
  'undefined',
  'false',
  'true',
  'empty',
  'unset',
  'n/a',
]);

function isPlausibleApiKey(candidate: string): boolean {
  const lower = candidate.toLowerCase();
  if (candidate.length < 16) return false;
  if (PLACEHOLDER_KEY_VALUES.has(lower)) return false;
  if (/^(your_|<|replace|todo|placeholder|example)/i.test(candidate)) return false;
  return true;
}

function stateKey(apiKey: string, scope?: string): string {
  return scope ? `${scope}::${apiKey}` : apiKey;
}

function parseKeysFromEnv(): string[] {
  const multi = process.env.GEMINI_API_KEYS?.trim() ?? '';
  const fallbackGoogle = process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim() ?? '';
  const fallbackGemini = process.env.GEMINI_API_KEY?.trim() ?? '';

  const signature = `${multi}|${fallbackGoogle}|${fallbackGemini}`;
  if (signature !== lastRawSignature) {
    lastRawSignature = signature;
    // Reset index if environment configuration changed dynamically
    roundRobinIndex = 0;
  }

  const collectKeys = (raw: string, allowCommaSplit: boolean): string[] => {
    const seen = new Set<string>();
    const parts = allowCommaSplit ? raw.split(',') : [raw];
    for (const part of parts) {
      const trimmed = part.trim().replace(/^["']|["']$/g, '');
      if (trimmed && isPlausibleApiKey(trimmed)) {
        seen.add(trimmed);
      }
    }
    return Array.from(seen);
  };

  if (multi) {
    const multiKeys = collectKeys(multi, true);
    if (multiKeys.length > 0) return multiKeys;
  }
  if (fallbackGoogle) {
    const googleKeys = collectKeys(fallbackGoogle, false);
    if (googleKeys.length > 0) return googleKeys;
  }
  if (fallbackGemini) {
    const geminiKeys = collectKeys(fallbackGemini, false);
    if (geminiKeys.length > 0) return geminiKeys;
  }

  return [];
}

/**
 * Returns the list of configured API keys in priority order:
 * 1. GEMINI_API_KEYS (comma-separated)
 * 2. GOOGLE_GENERATIVE_AI_API_KEY (single-key fallback)
 * 3. GEMINI_API_KEY (runtime environment secret fallback)
 */
export function getConfiguredApiKeys(): string[] {
  return parseKeysFromEnv();
}

/**
 * Parses a cooldown duration in milliseconds from a rate-limit/quota error message,
 * falling back to DEFAULT_COOLDOWN_MS when no retry delay is present.
 */
export function parseQuotaCooldownMs(errorMessage: string): number {
  const retryMatch = errorMessage.match(/retry\s+in\s+(?:(\d+)h)?(?:(\d+)m)?(?:(\d+(?:\.\d+)?)s)?/i);
  if (retryMatch && (retryMatch[1] || retryMatch[2] || retryMatch[3])) {
    const hours = Number(retryMatch[1] || 0);
    const minutes = Number(retryMatch[2] || 0);
    const seconds = Number(retryMatch[3] || 0);
    const totalMs = (hours * 3600 + minutes * 60 + seconds) * 1000;
    if (Number.isFinite(totalMs) && totalMs > 0) {
      return Math.min(Math.max(totalMs, DEFAULT_COOLDOWN_MS), MAX_COOLDOWN_MS);
    }
  }
  return DEFAULT_COOLDOWN_MS;
}

/**
 * Picks the next healthy API key using round-robin rotation.
 * Skips keys currently in quota cooldown for the given scope. If all keys are cooling down,
 * returns the key whose cooldown expires soonest.
 */
export function getNextApiKey(excludeKeys?: Set<string>, scope?: string): string | null {
  const keys = parseKeysFromEnv();
  if (keys.length === 0) {
    return null;
  }

  const now = Date.now();
  const count = keys.length;

  // First pass: round-robin for a key not excluded and not in cooldown
  for (let offset = 0; offset < count; offset += 1) {
    const idx = (roundRobinIndex + offset) % count;
    const candidate = keys[idx];
    if (excludeKeys?.has(candidate)) {
      continue;
    }
    const cooldownUntil = keyStates.get(stateKey(candidate, scope))?.cooldownUntil ?? 0;
    if (cooldownUntil <= now) {
      roundRobinIndex = (idx + 1) % count;
      return candidate;
    }
  }

  // Second pass: if all non-excluded keys are cooling down, pick the soonest to expire
  let bestKey: string | null = null;
  let bestExpiry = Infinity;
  let bestIdx = 0;

  for (let offset = 0; offset < count; offset += 1) {
    const idx = (roundRobinIndex + offset) % count;
    const candidate = keys[idx];
    if (excludeKeys?.has(candidate)) {
      continue;
    }
    const cooldownUntil = keyStates.get(stateKey(candidate, scope))?.cooldownUntil ?? 0;
    if (cooldownUntil < bestExpiry) {
      bestExpiry = cooldownUntil;
      bestKey = candidate;
      bestIdx = idx;
    }
  }

  if (bestKey) {
    roundRobinIndex = (bestIdx + 1) % count;
  }
  return bestKey;
}

/**
 * Places an API key into a temporary quota cooldown for the optional scope (e.g. model name).
 */
export function markKeyCooldown(
  apiKey: string,
  durationMs: number = DEFAULT_COOLDOWN_MS,
  scope?: string,
): void {
  const safeDuration = Math.min(Math.max(durationMs, 1_000), MAX_COOLDOWN_MS);
  keyStates.set(stateKey(apiKey, scope), {cooldownUntil: Date.now() + safeDuration});
}

/**
 * Clears any recorded cooldown for a key/scope after a successful request.
 */
export function markKeySuccess(apiKey: string, scope?: string): void {
  const key = stateKey(apiKey, scope);
  if (keyStates.has(key)) {
    keyStates.delete(key);
  }
}

/**
 * Returns a cached GoogleGenAI client bound to the given API key.
 */
export function getAiClientForKey(apiKey: string): GoogleGenAI {
  let client = clientCache.get(apiKey);
  if (!client) {
    client = new GoogleGenAI({
      apiKey,
      httpOptions: {headers: {'User-Agent': 'aistudio-build'}},
    });
    clientCache.set(apiKey, client);
  }
  return client;
}

/**
 * Convenience helper to acquire the next round-robin API key and its cached client.
 */
export function resolveNextAiClient(
  excludeKeys?: Set<string>,
  scope?: string,
): {apiKey: string; client: GoogleGenAI} | null {
  const apiKey = getNextApiKey(excludeKeys, scope);
  if (!apiKey) {
    return null;
  }
  return {apiKey, client: getAiClientForKey(apiKey)};
}

/**
 * Returns whether an error looks like a quota or rate-limit failure eligible for key rotation.
 */
export function isQuotaOrRateLimitError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  const lower = raw.toLowerCase();
  return (
    lower.includes('429') ||
    lower.includes('resource_exhausted') ||
    lower.includes('rate limit') ||
    lower.includes('quota')
  );
}
