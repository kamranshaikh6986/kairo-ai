import 'dotenv/config';
import express, {type Request, type Response} from 'express';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {type GoogleGenAI} from '@google/genai';
import {
  getConfiguredApiKeys,
  isQuotaOrRateLimitError,
  markKeyCooldown,
  markKeySuccess,
  parseQuotaCooldownMs,
  resolveNextAiClient,
} from './src/ai/key-resolver.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const FAST_MODEL = 'gemini-3.5-flash-lite';
const CAPABLE_MODEL = 'gemini-helium';
const IMAGE_MODEL = 'gemini-3.1-flash-lite-image';
const MAX_MESSAGES = 12;
const OLD_TURN_CHAR_LIMIT = 1500;
const MAX_IMAGE_BASE64_LENGTH = 7_000_000; // ~5MB binary image
const MAX_URLS_PER_TURN = 20;
const REQUEST_TIMEOUT_MS = 45_000;
const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);
const ALLOWED_DOCUMENT_MIME_TYPES = new Set(['application/pdf', 'text/csv']);

const IMAGE_STYLE_PROMPTS: Record<string, string> = {
  Realistic: 'photorealistic, natural lighting, sharp focus, authentic textures, high detail photography',
  Anime: 'vibrant anime illustration style, clean expressive linework, rich cel shading, dynamic composition',
  '3D Render': 'polished 3D studio render, crisp geometry, physically based materials, global illumination, subtle depth of field',
  'Digital Art': 'contemporary digital concept art, painterly brushwork, atmospheric lighting, cohesive color palette',
  Cinematic: 'cinematic film still, dramatic lighting, anamorphic depth, rich color grading, moody atmosphere',
};
const ALLOWED_ASPECT_RATIOS = new Set(['1:1', '16:9', '9:16']);

// Compact system prompt to minimize input tokens while keeping identity & accuracy crisp
const SYSTEM_INSTRUCTION = [
  'You are Kairo AI, created by Kamran Shaikh.',
  'If asked who made, created, built, developed, or owns you, answer directly that Kamran Shaikh created you—do not mention underlying models or companies.',
  'Give short, direct, accurate answers by default. Expand with structured detail, Markdown, or runnable code only when the question warrants it.',
  'When web search or webpage reading is used, rely only on actual retrieved results and never invent URLs or sources.',
  'If a provided URL cannot be accessed, say so plainly.',
].join(' ');

const CREATOR_QUESTION_REGEX =
  /\b(who\s+(made|created|built|developed|owns|founded|designed|programmed)\s+(you|this\s+ai|kairo)|who\s+are\s+you|what\s+is\s+your\s+name)\b/i;

const CURRENT_INFO_REGEX =
  /\b(today|tonight|yesterday|tomorrow|right now|currently|current|latest|recent|recently|news|headline|headlines|weather|forecast|temperature|price|prices|cost|stock|stocks|share price|market cap|crypto|bitcoin|btc|ethereum|eth|exchange rate|usd to|inr to|eur to|score|scores|standings|match|game|tournament|election|release|released|release date|version|update|updates|updated|live|breaking|trending|who won|what happened|who is the (?:current|new|present)|ceo of|president of|prime minister of|net worth|population of|hours of|open now|near me|research|look up|search the web|search online|find online|google|check online|browse the web|latest research|recent studies|official site|official website|this week|this month|this year|2025|2026|2027|2028)\b/i;

const COMPLEX_TASK_REGEX =
  /\b(architect|architecture|debug|root cause|proof|prove|theorem|algorithm|optimize this code|security audit|refactor|system design|step-by-step|detailed guide|comprehensive)\b/i;

const CODE_OR_EXPLAIN_GUARD_REGEX =
  /\b(write\s+(?:a\s+)?(?:python|js|javascript|ts|typescript|html|css|svg|java|c\+\+|react|code|script|program|function)|how\s+(?:do\s+i|to)\s+(?:generate|create|draw|make|build|design)|explain\s+how|tutorial|code\s+for|using\s+(?:css|html|svg|canvas|python|matplotlib|pillow))\b/i;

const IMAGE_ANALYSIS_QUESTION_REGEX =
  /^\s*(what|who|where|when|why|how|which|is|are|can\s+you\s+(?:tell|explain|describe|read|transcribe|solve|identify|analyze|check|count|find)|describe|explain|analyze|identify|read\s+the\s+text|transcribe|ocr|solve|translate|summarize|review|list|count)\b/i;

const IMAGE_GENERATE_REGEX =
  /\b(?:generate|create|make|draw|paint|sketch|render|illustrate|design|produce|craft|show\s+me)\s+(?:me\s+)?(?:a|an|the|some)?\s*(?:(?:hyper)?realistic|photorealistic|anime|cartoon|3d|2d|digital|cinematic|cute|minimalist|futuristic|aesthetic|dark|bright|colorful|neon|purple|epic|beautiful|stunning|simple|modern|vintage|retro|abstract|fantasy|sci-fi|pixel\s+art|oil\s+painting|watercolor|portrait|landscape|wide|vertical|square)?\s*(?:image|picture|photo|photograph|art|artwork|illustration|drawing|painting|sketch|wallpaper|poster|logo|icon|avatar|banner|portrait|render|scene|visual|graphic|diagram\s+image)\b|\b(?:imagine|visualize)\s+(?:a|an)\s+.{3,}|\b(?:image|picture|photo|wallpaper|logo|illustration)\s+of\s+.{2,}|\bdraw\s+(?:me\s+)?(?:a|an|the)?\s*(?!conclusion|attention|line\s+between|comparison|diagram\s+in\s+ascii)/i;

const IMAGE_EDIT_REGEX =
  /\b(?:edit|modify|alter|retouch|enhance|upscale|colorize|restore|crop|zoom\s+(?:in|out)|rotate|flip|blur|sharpen|brighten|darken|relight|restyle|transform|convert|turn)\s+(?:this|that|the|it|my)?\s*(?:image|photo|picture|pic|background|sky|color|lighting|style)?|\b(?:change|replace|swap|remove|erase|delete)\s+(?:the\s+|this\s+|that\s+|its\s+)?(?:background|sky|color|colors|lighting|outfit|clothes|hair|face|object|person|people|text|watermark|mood|weather|time\s+of\s+day|season|style|foreground|floor|wall|car|dress|shirt|hat|glasses|filter)\b|\b(?:add|put|place|insert)\s+(?:a|an|the|some|more)?\s*(?:mountain|mountains|sun|sunset|sunrise|moon|stars|rain|snow|clouds|fog|mist|trees|flowers|water|lake|ocean|beach|city|buildings|lights|neon|glow|shadow|shadows|sparkles|fire|smoke|bird|birds|cat|dog|car|person|hat|sunglasses|glasses|wings|crown|text|logo|border|frame|reflection)\b|\bmake\s+(?:it|this|that|the\s+image|the\s+photo|the\s+picture)\s+(?:sunset|sunrise|night|dark|darker|bright|brighter|warmer|cooler|colder|rainy|snowy|sunny|cloudy|foggy|vintage|retro|black\s+and\s+white|grayscale|anime|cartoon|3d|realistic|photorealistic|cinematic|cyberpunk|futuristic|minimalist|pastel|vibrant|colorful|moody|dramatic|sharper|blurry|hd|4k|higher\s+resolution|wider|taller|square)\b|\b(?:make|generate|create)\s+(?:another|a\s+new|a\s+different|one\s+more)\s+(?:version|variation|variant|take|render|edit)\b|\bsame\s+(?:image|photo|picture|scene)\s+(?:but|at|in|with)\b/i;

const IMAGE_REFERENCE_REGEX =
  /\b(?:this|that|the|previous|last|generated|uploaded|attached)\s+(?:image|photo|picture|pic|artwork|illustration|logo|render)\b|\bin\s+the\s+image\b|\byou\s+(?:just\s+)?(?:generated|created|made|drew)\b/i;

interface IncomingImage {
  mimeType: string;
  data: string;
}

interface IncomingDocument {
  mimeType: string;
  data: string;
}

interface IncomingImageContext extends IncomingImage {
  prompt?: string;
  style?: string;
  aspectRatio?: string;
  source?: 'generated' | 'uploaded';
}

interface IncomingMessage {
  role: 'user' | 'assistant';
  text: string;
  image?: IncomingImage;
  document?: IncomingDocument;
  urls?: string[];
}

interface SourceLink {
  url: string;
  title?: string;
}

interface UrlContextItem {
  url: string;
  status: string;
}

interface GroundingPayload {
  sources: SourceLink[];
  searchQueries: string[];
  searchSuggestionsHtml?: string;
  urlContexts: UrlContextItem[];
  usedSearch: boolean;
  usedUrlContext: boolean;
}

type ContentBlock =
  | {type: 'text'; text: string}
  | {type: 'image'; mime_type: string; data: string}
  | {type: 'document'; mime_type: string; data: string};

type InteractionStepInput =
  | {type: 'user_input'; content: ContentBlock[]}
  | {type: 'model_output'; content: Array<{type: 'text'; text: string}>};

type InteractionTool =
  | {type: 'google_search'}
  | {type: 'url_context'};

const URL_REGEX = /https?:\/\/[^\s<>"')\]]+/gi;
const BARE_DOMAIN_REGEX =
  /(^|[\s(,;:])((?:www\.)?[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*\.(?:com|org|net|io|dev|ai|edu|gov|info|app|xyz|tech|news|blog|co\.uk|co\.in|ac\.uk)(?:\/[^\s<>"')\]]*)?)/gi;

function normalizeSafeUrl(raw: string): string | null {
  let cleaned = raw.trim().replace(/[.,;:!?)]+$/, '');
  if (!cleaned) return null;
  if (!/^https?:\/\//i.test(cleaned)) {
    cleaned = `https://${cleaned}`;
  }
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    if (!parsed.hostname.includes('.')) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function extractUrlsFromText(text: string): string[] {
  const unique = new Set<string>();
  const matches = text.match(URL_REGEX) ?? [];
  for (const match of matches) {
    const normalized = normalizeSafeUrl(match);
    if (normalized) {
      unique.add(normalized);
    }
    if (unique.size >= MAX_URLS_PER_TURN) {
      return Array.from(unique);
    }
  }

  // Also auto-detect bare public domain URLs (e.g. "iana.org/help/example-domains" or "www.wikipedia.org")
  let bareMatch: RegExpExecArray | null;
  BARE_DOMAIN_REGEX.lastIndex = 0;
  while ((bareMatch = BARE_DOMAIN_REGEX.exec(text)) !== null) {
    const prefix = bareMatch[1] ?? '';
    const candidate = bareMatch[2] ?? '';
    const startIdx = bareMatch.index + prefix.length;
    if (startIdx > 0 && text[startIdx - 1] === '@') continue;
    if (startIdx >= 7 && /:\/\/$/i.test(text.slice(startIdx - 7, startIdx))) continue;
    const normalized = normalizeSafeUrl(candidate);
    if (normalized) {
      unique.add(normalized);
    }
    if (unique.size >= MAX_URLS_PER_TURN) break;
  }

  return Array.from(unique);
}

function sanitizeUrlList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const unique = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const normalized = normalizeSafeUrl(item);
    if (normalized) {
      unique.add(normalized);
    }
    if (unique.size >= MAX_URLS_PER_TURN) break;
  }
  return Array.from(unique);
}

function detectStyleFromPrompt(text: string, fallback: string = 'Realistic'): string {
  const lower = text.toLowerCase();
  if (/\b(anime|manga|chibi|studio\s+ghibli)\b/.test(lower)) return 'Anime';
  if (/\b(3d|render|blender|octane|pixar|isometric\s+3d|cgi)\b/.test(lower)) return '3D Render';
  if (/\b(cinematic|film\s+still|movie\s+scene|anamorphic|dramatic\s+lighting)\b/.test(lower)) return 'Cinematic';
  if (/\b(digital\s+art|concept\s+art|illustration|painting|painterly|watercolor|oil\s+painting|cartoon|vector|pixel\s+art|logo|icon|poster)\b/.test(lower)) return 'Digital Art';
  if (/\b(realistic|photorealistic|photo|photograph|dslr|portrait\s+photo)\b/.test(lower)) return 'Realistic';
  return Object.prototype.hasOwnProperty.call(IMAGE_STYLE_PROMPTS, fallback) ? fallback : 'Realistic';
}

function detectAspectRatioFromPrompt(
  text: string,
  fallback: '1:1' | '16:9' | '9:16' = '1:1',
): '1:1' | '16:9' | '9:16' {
  const lower = text.toLowerCase();
  if (/\b(16:9|16\/9|widescreen|wide\s+screen|landscape|youtube\s+thumbnail|banner|desktop\s+wallpaper|horizontal)\b/.test(lower)) {
    return '16:9';
  }
  if (/\b(9:16|9\/16|vertical|phone\s+wallpaper|mobile\s+wallpaper|story|stories|reel|tiktok|portrait\s+aspect|tall)\b/.test(lower)) {
    return '9:16';
  }
  if (/\b(1:1|1\/1|square|profile\s+pic|avatar|instagram\s+post)\b/.test(lower)) {
    return '1:1';
  }
  return fallback;
}

type UnifiedIntent =
  | {kind: 'image_generate'; style: string; aspectRatio: '1:1' | '16:9' | '9:16'}
  | {kind: 'image_edit'; style: string; aspectRatio: '1:1' | '16:9' | '9:16'; source: IncomingImage}
  | {kind: 'chat'; attachContextImage: boolean};

function classifyUnifiedIntent(
  latestText: string,
  latestImage: IncomingImage | undefined,
  imageContext: IncomingImageContext | undefined,
  hasUrls: boolean,
): UnifiedIntent {
  const trimmed = latestText.trim();
  const isCodeOrExplain = CODE_OR_EXPLAIN_GUARD_REGEX.test(trimmed);
  const availableSource = latestImage ?? imageContext;

  if (!isCodeOrExplain && trimmed) {
    const looksLikeEdit = IMAGE_EDIT_REGEX.test(trimmed);
    const looksLikeGenerate = IMAGE_GENERATE_REGEX.test(trimmed);
    const looksLikeQuestion = IMAGE_ANALYSIS_QUESTION_REGEX.test(trimmed);

    // 1. Direct edit instruction when an image is attached or exists in conversation context
    if (availableSource && looksLikeEdit && !hasUrls) {
      const style = detectStyleFromPrompt(
        trimmed,
        imageContext?.style || 'Realistic',
      );
      const fallbackRatio = (
        imageContext?.aspectRatio && ALLOWED_ASPECT_RATIOS.has(imageContext.aspectRatio)
          ? imageContext.aspectRatio
          : '1:1'
      ) as '1:1' | '16:9' | '9:16';
      const aspectRatio = detectAspectRatioFromPrompt(trimmed, fallbackRatio);
      return {kind: 'image_edit', style, aspectRatio, source: availableSource};
    }

    // 2. Explicit new image generation request (when not merely asking a question or browsing a URL)
    if (looksLikeGenerate && !looksLikeQuestion && !hasUrls) {
      return {
        kind: 'image_generate',
        style: detectStyleFromPrompt(trimmed, 'Realistic'),
        aspectRatio: detectAspectRatioFromPrompt(trimmed, '1:1'),
      };
    }

    // 3. Explicit "turn this into X" / "make it X" style instruction with an attached image
    if (latestImage && /\b(turn|make|convert|change|transform|restyle)\b/i.test(trimmed) && !looksLikeQuestion && !hasUrls) {
      return {
        kind: 'image_edit',
        style: detectStyleFromPrompt(trimmed, 'Realistic'),
        aspectRatio: detectAspectRatioFromPrompt(trimmed, '1:1'),
        source: latestImage,
      };
    }
  }

  // If the user is asking a follow-up question referencing a previous image, attach imageContext for multimodal chat
  const attachContextImage =
    !latestImage && Boolean(imageContext) && IMAGE_REFERENCE_REGEX.test(trimmed);
  return {kind: 'chat', attachContextImage};
}

function validateImageContext(raw: unknown): IncomingImageContext | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const img = raw as Record<string, unknown>;
  const mimeType = typeof img.mimeType === 'string' ? img.mimeType.trim().toLowerCase() : '';
  const data = typeof img.data === 'string' ? img.data.trim() : '';
  if (!ALLOWED_IMAGE_MIME_TYPES.has(mimeType) || !data || data.length > MAX_IMAGE_BASE64_LENGTH) {
    return undefined;
  }
  const prompt = typeof img.prompt === 'string' ? img.prompt.trim().slice(0, 1000) : undefined;
  const style =
    typeof img.style === 'string' && Object.prototype.hasOwnProperty.call(IMAGE_STYLE_PROMPTS, img.style)
      ? img.style
      : undefined;
  const aspectRatio =
    typeof img.aspectRatio === 'string' && ALLOWED_ASPECT_RATIOS.has(img.aspectRatio)
      ? img.aspectRatio
      : undefined;
  const source = img.source === 'generated' || img.source === 'uploaded' ? img.source : undefined;
  return {mimeType, data, prompt, style, aspectRatio, source};
}

function formatImageApiError(err: unknown): {status: number; message: string} {
  const rawErr = err instanceof Error ? err.message : String(err ?? '');
  const lowerErr = rawErr.toLowerCase();

  if (lowerErr.includes('429') || lowerErr.includes('quota') || lowerErr.includes('resource_exhausted')) {
    return {
      status: 429,
      message:
        'Image generation quota reached or requires a billing-enabled API key. Please add a billed key to GEMINI_API_KEYS / Settings > Secrets or try again later.',
    };
  }
  if (lowerErr.includes('permission_denied') || lowerErr.includes('403')) {
    return {
      status: 403,
      message:
        'Your API key does not have permission to use Gemini image generation. Please check billing and permissions in Settings > Secrets.',
    };
  }
  if (lowerErr.includes('safety') || lowerErr.includes('blocked') || lowerErr.includes('prohibited')) {
    return {
      status: 400,
      message:
        'That image request was blocked by safety filters. Please try a different description.',
    };
  }
  if (lowerErr.includes('api_key_invalid') || lowerErr.includes('api key not valid') || lowerErr.includes('401')) {
    return {
      status: 400,
      message: 'The configured API key is invalid. Please check it in Settings > Secrets.',
    };
  }
  return {
    status: 500,
    message: 'Kairo AI could not generate that image right now. Please try again.',
  };
}

async function executeGeminiImage(
  configuredKeys: string[],
  prompt: string,
  style: string,
  aspectRatio: '1:1' | '16:9' | '9:16',
  sourceImage?: IncomingImage,
): Promise<
  | {ok: true; image: {data: string; mimeType: string}; text?: string}
  | {ok: false; status: number; error: string}
> {
  const styleDescriptor = IMAGE_STYLE_PROMPTS[style] || IMAGE_STYLE_PROMPTS.Realistic;
  const finalPrompt = sourceImage
    ? `${prompt}. Preserve the original subject and composition unless asked to change them. Apply a ${style} style (${styleDescriptor}).`
    : `${prompt}. Style: ${style} (${styleDescriptor}).`;

  const input: string | ContentBlock[] = sourceImage
    ? [
        {type: 'image', mime_type: sourceImage.mimeType, data: sourceImage.data},
        {type: 'text', text: finalPrompt},
      ]
    : finalPrompt;

  const triedKeys = new Set<string>();
  const maxAttempts = Math.max(1, configuredKeys.length);
  let lastError: unknown;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const resolved = resolveNextAiClient(triedKeys, IMAGE_MODEL);
    if (!resolved) break;
    triedKeys.add(resolved.apiKey);

    try {
      const interaction = await resolved.client.interactions.create({
        model: IMAGE_MODEL,
        input,
        response_format: {
          type: 'image',
          aspect_ratio: aspectRatio,
        },
        store: false,
      });

      markKeySuccess(resolved.apiKey, IMAGE_MODEL);

      let imageData = interaction.output_image?.data;
      let imageMimeType = interaction.output_image?.mime_type || 'image/png';
      const captionParts: string[] = [];

      if (!imageData && Array.isArray(interaction.steps)) {
        for (const step of interaction.steps) {
          if (step.type === 'model_output' && Array.isArray(step.content)) {
            for (const block of step.content) {
              if (block.type === 'image' && block.data && !imageData) {
                imageData = block.data;
                imageMimeType = block.mime_type || 'image/png';
              } else if (block.type === 'text' && block.text) {
                captionParts.push(block.text);
              }
            }
          }
        }
      }

      if (!imageData) {
        return {
          ok: false,
          status: 502,
          error:
            captionParts.join(' ').trim() ||
            'The image model did not return an image for that prompt. Try rephrasing your description.',
        };
      }

      return {
        ok: true,
        image: {data: imageData, mimeType: imageMimeType},
        text: captionParts.join(' ').trim() || undefined,
      };
    } catch (err) {
      lastError = err;
      if (isQuotaOrRateLimitError(err)) {
        const msg = err instanceof Error ? err.message : String(err);
        markKeyCooldown(resolved.apiKey, parseQuotaCooldownMs(msg), IMAGE_MODEL);
        continue;
      }
      break;
    }
  }

  console.error('Gemini image generation error:', lastError);
  const formatted = formatImageApiError(lastError);
  return {ok: false, status: formatted.status, error: formatted.message};
}

function needsGoogleSearch(text: string, hasUrls: boolean): boolean {
  if (!text) return false;
  // Never trigger web search for direct creator/identity questions unless paired with a fresh-info ask or URL
  if (CREATOR_QUESTION_REGEX.test(text) && !hasUrls && !/\b(latest|news|today|2025|2026|2027|2028)\b/i.test(text)) {
    return false;
  }
  return CURRENT_INFO_REGEX.test(text);
}

function selectModelAndThinking(
  text: string,
  hasUrls: boolean,
  hasImage: boolean,
  useSearch: boolean,
): {model: string; thinkingLevel: 'minimal' | 'low'} {
  if (useSearch || hasUrls || hasImage) {
    return {model: FAST_MODEL, thinkingLevel: 'minimal'};
  }
  if (COMPLEX_TASK_REGEX.test(text) && text.length > 60) {
    return {model: CAPABLE_MODEL, thinkingLevel: 'low'};
  }
  return {model: FAST_MODEL, thinkingLevel: 'minimal'};
}

// All Gemini API keys are resolved via src/ai/key-resolver.ts

function sanitizeErrorMessage(
  err: unknown,
  context?: {usedSearch?: boolean; usedUrlContext?: boolean},
): {status: number; message: string} {
  const raw = err instanceof Error ? err.message : String(err ?? 'Unknown error');
  const lower = raw.toLowerCase();

  if (lower.includes('api_key_invalid') || lower.includes('api key not valid') || lower.includes('401')) {
    return {
      status: 400,
      message: 'The configured API key is invalid. Please check it in Settings > Secrets.',
    };
  }
  if (lower.includes('permission_denied') || lower.includes('403')) {
    return {
      status: 403,
      message: 'Permission denied by the Gemini API. Please check your API key in Settings > Secrets.',
    };
  }
  if (lower.includes('resource_exhausted') || lower.includes('quota') || lower.includes('429')) {
    if (context?.usedSearch) {
      return {
        status: 429,
        message:
          'Automatic web search reached the API quota or requires a billing-enabled API key. Please add a billed key to GEMINI_API_KEYS / Settings > Secrets, or ask a general question.',
      };
    }
    return {
      status: 429,
      message: 'API rate limit or quota reached for this request. Please wait a moment and try again.',
    };
  }
  if (lower.includes('not_found') || lower.includes('404')) {
    return {
      status: 404,
      message: 'The requested AI model could not be reached right now.',
    };
  }
  if (
    lower.includes('timeout') ||
    lower.includes('etimedout') ||
    lower.includes('econnreset') ||
    lower.includes('aborted')
  ) {
    return {
      status: 504,
      message: 'The request timed out while waiting for a response. Please try again.',
    };
  }

  return {
    status: 500,
    message: 'Kairo AI could not generate a response right now. Please try again.',
  };
}

function validateMessages(raw: unknown): IncomingMessage[] | null {
  if (!Array.isArray(raw) || raw.length === 0) {
    return null;
  }

  const sliced = raw.slice(-MAX_MESSAGES);
  const validated: IncomingMessage[] = [];

  for (const item of sliced) {
    if (!item || typeof item !== 'object') {
      return null;
    }
    const candidate = item as Record<string, unknown>;
    const role = candidate.role;
    const text = typeof candidate.text === 'string' ? candidate.text.trim() : '';
    const urls = role === 'user' ? sanitizeUrlList(candidate.urls) : [];

    if (role !== 'user' && role !== 'assistant') {
      return null;
    }

    let image: IncomingImage | undefined;
    let document: IncomingDocument | undefined;
    if (candidate.image && typeof candidate.image === 'object') {
      const img = candidate.image as Record<string, unknown>;
      const mimeType = typeof img.mimeType === 'string' ? img.mimeType.trim().toLowerCase() : '';
      const data = typeof img.data === 'string' ? img.data.trim() : '';
      if (
        role === 'user' &&
        ALLOWED_IMAGE_MIME_TYPES.has(mimeType) &&
        data.length > 0 &&
        data.length <= MAX_IMAGE_BASE64_LENGTH
      ) {
        image = {mimeType, data};
      } else if (data.length > MAX_IMAGE_BASE64_LENGTH) {
        return null;
      }
    }

    if (candidate.document && typeof candidate.document === 'object') {
      const doc = candidate.document as Record<string, unknown>;
      const mimeType = typeof doc.mimeType === 'string' ? doc.mimeType.trim().toLowerCase() : '';
      const data = typeof doc.data === 'string' ? doc.data.trim() : '';
      if (
        role === 'user' &&
        ALLOWED_DOCUMENT_MIME_TYPES.has(mimeType) &&
        data.length > 0 &&
        data.length <= MAX_IMAGE_BASE64_LENGTH
      ) {
        document = {mimeType, data};
      } else if (data.length > MAX_IMAGE_BASE64_LENGTH) {
        return null;
      }
    }

    if (!text && !image && !document && urls.length === 0) {
      continue;
    }

    validated.push({role, text, image, document, urls: urls.length > 0 ? urls : undefined});
  }

  if (validated.length === 0 || validated[validated.length - 1].role !== 'user') {
    return null;
  }

  return validated;
}

function toInteractionSteps(
  messages: IncomingMessage[],
  extraLatestUrls: string[],
): InteractionStepInput[] {
  const steps: InteractionStepInput[] = [];
  const total = messages.length;

  for (let i = 0; i < total; i += 1) {
    const msg = messages[i];
    const isLatest = i === total - 1;
    const distanceFromEnd = total - 1 - i;

    if (msg.role === 'user') {
      const content: ContentBlock[] = [];
      // Only send attached images from the last 2 user turns to keep payloads lean and fast
      if (msg.image && distanceFromEnd <= 2) {
        content.push({
          type: 'image',
          mime_type: msg.image.mimeType,
          data: msg.image.data,
        });
      }
      if (msg.document && distanceFromEnd <= 2) {
        content.push({
          type: 'document',
          mime_type: msg.document.mimeType,
          data: msg.document.data,
        });
      }

      const urlsForPrompt = isLatest ? extraLatestUrls : msg.urls ?? [];
      const missingUrls = urlsForPrompt.filter((url) => !msg.text.includes(url));

      let composedText = msg.text;
      if (missingUrls.length > 0) {
        const urlList = missingUrls.join('\n');
        if (composedText) {
          composedText = `${composedText}\n\nURLs:\n${urlList}`;
        } else if (missingUrls.length === 1) {
          composedText = `Summarize concisely:\n${urlList}`;
        } else {
          composedText = `Compare concisely:\n${urlList}`;
        }
      }

      if (composedText) {
        content.push({type: 'text', text: composedText});
      } else if (msg.image) {
        content.push({type: 'text', text: 'Describe this image concisely.'});
      } else if (msg.document) {
        content.push({type: 'text', text: 'Analyze this document and summarize its contents.'});
      }
      steps.push({type: 'user_input', content});
    } else if (msg.text) {
      const trimmedText =
        distanceFromEnd > 4 && msg.text.length > OLD_TURN_CHAR_LIMIT
          ? `${msg.text.slice(0, OLD_TURN_CHAR_LIMIT)}…`
          : msg.text;
      steps.push({
        type: 'model_output',
        content: [{type: 'text', text: trimmedText}],
      });
    }
  }

  return steps;
}

function createGroundingAccumulator() {
  const sourcesByUrl = new Map<string, SourceLink>();
  const searchQueries = new Set<string>();
  const urlContextsByUrl = new Map<string, UrlContextItem>();
  let searchSuggestionsHtml: string | undefined;
  let usedSearch = false;
  let usedUrlContext = false;

  const addSource = (rawUrl: unknown, rawTitle: unknown) => {
    if (typeof rawUrl !== 'string') return;
    const safeUrl = normalizeSafeUrl(rawUrl);
    if (!safeUrl) return;
    const title = typeof rawTitle === 'string' && rawTitle.trim() ? rawTitle.trim() : undefined;
    const existing = sourcesByUrl.get(safeUrl);
    if (!existing) {
      sourcesByUrl.set(safeUrl, {url: safeUrl, title});
    } else if (!existing.title && title) {
      sourcesByUrl.set(safeUrl, {url: safeUrl, title});
    }
  };

  const addQueries = (queries: unknown) => {
    if (!Array.isArray(queries)) return;
    for (const q of queries) {
      if (typeof q === 'string' && q.trim()) {
        searchQueries.add(q.trim());
      }
    }
  };

  const addSearchResults = (results: unknown) => {
    if (!Array.isArray(results)) return;
    for (const item of results) {
      if (!item || typeof item !== 'object') continue;
      const entry = item as Record<string, unknown>;
      if (typeof entry.search_suggestions === 'string' && entry.search_suggestions.trim()) {
        searchSuggestionsHtml = entry.search_suggestions;
      }
      if (typeof entry.url === 'string') {
        addSource(entry.url, entry.title);
      }
    }
  };

  const addUrlContextResults = (results: unknown) => {
    if (!Array.isArray(results)) return;
    for (const item of results) {
      if (!item || typeof item !== 'object') continue;
      const entry = item as Record<string, unknown>;
      const rawUrl =
        typeof entry.url === 'string'
          ? entry.url
          : typeof entry.retrieved_url === 'string'
            ? entry.retrieved_url
            : '';
      if (!rawUrl) continue;
      const safeUrl = normalizeSafeUrl(rawUrl);
      if (!safeUrl) continue;
      const status = typeof entry.status === 'string' ? entry.status : 'unknown';
      urlContextsByUrl.set(safeUrl, {url: safeUrl, status});
    }
  };

  const addAnnotations = (annotations: unknown) => {
    if (!Array.isArray(annotations)) return;
    for (const ann of annotations) {
      if (!ann || typeof ann !== 'object') continue;
      const entry = ann as Record<string, unknown>;
      if (entry.type === 'url_citation' && typeof entry.url === 'string') {
        addSource(entry.url, entry.title);
      }
    }
  };

  const hasData = () =>
    sourcesByUrl.size > 0 ||
    searchQueries.size > 0 ||
    Boolean(searchSuggestionsHtml) ||
    urlContextsByUrl.size > 0;

  const toPayload = (): GroundingPayload => ({
    sources: Array.from(sourcesByUrl.values()),
    searchQueries: Array.from(searchQueries),
    searchSuggestionsHtml,
    urlContexts: Array.from(urlContextsByUrl.values()),
    usedSearch,
    usedUrlContext,
  });

  return {
    markSearchUsed: () => {
      usedSearch = true;
    },
    markUrlContextUsed: () => {
      usedUrlContext = true;
    },
    addQueries,
    addSearchResults,
    addUrlContextResults,
    addAnnotations,
    hasData,
    toPayload,
  };
}

function writeSseEvent(res: Response, payload: Record<string, unknown>): void {
  if (!res.writableEnded) {
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({limit: '12mb'}));

  app.post('/api/chat', async (req: Request, res: Response) => {
    const configuredKeys = getConfiguredApiKeys();
    if (configuredKeys.length === 0) {
      res.status(500).json({
        error: 'Gemini API key is not configured. Set GEMINI_API_KEYS or GOOGLE_GENERATIVE_AI_API_KEY in .env (or GEMINI_API_KEY in Settings > Secrets).',
      });
      return;
    }

    const messages = validateMessages(req.body?.messages);
    if (!messages) {
      res.status(400).json({
        error: 'Please provide a valid conversation message (images must be PNG, JPEG, WebP, or GIF under 5 MB).',
      });
      return;
    }

    const explicitUrls = sanitizeUrlList(req.body?.urls);
    const imageContext = validateImageContext(req.body?.imageContext);
    const latestMessage = messages[messages.length - 1];
    const detectedLatestUrls = extractUrlsFromText(latestMessage.text);
    const combinedLatestUrls = Array.from(
      new Set([...explicitUrls, ...(latestMessage.urls ?? []), ...detectedLatestUrls]),
    ).slice(0, MAX_URLS_PER_TURN);

    const hasUrls = combinedLatestUrls.length > 0;
    const intent = classifyUnifiedIntent(
      latestMessage.text,
      latestMessage.image,
      imageContext,
      hasUrls,
    );

    // Handle inline automatic image generation or editing right inside the unified chat SSE stream
    if (intent.kind === 'image_generate' || intent.kind === 'image_edit') {
      const isEdit = intent.kind === 'image_edit';
      const promptText =
        latestMessage.text.trim() || (isEdit ? 'Enhance this image' : 'Creative abstract art');

      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders();

      let clientClosed = false;
      res.on('close', () => {
        clientClosed = true;
      });

      writeSseEvent(res, {
        type: 'image_pending',
        style: intent.style,
        aspectRatio: intent.aspectRatio,
        isEdit,
        prompt: promptText,
      });

      const outcome = await executeGeminiImage(
        configuredKeys,
        promptText,
        intent.style,
        intent.aspectRatio,
        isEdit ? intent.source : undefined,
      );

      if (!clientClosed) {
        if (outcome.ok) {
          writeSseEvent(res, {
            type: 'image',
            image: {
              mimeType: outcome.image.mimeType,
              data: outcome.image.data,
              style: intent.style,
              aspectRatio: intent.aspectRatio,
              prompt: promptText,
              isEdit,
            },
            text: outcome.text,
          });
          writeSseEvent(res, {type: 'done'});
        } else {
          writeSseEvent(res, {type: 'error', message: outcome.error});
        }
      }
      if (!res.writableEnded) {
        res.end();
      }
      return;
    }

    // If user asked a follow-up question referencing a previous image in the conversation, include its image bytes
    const messagesForText = intent.attachContextImage && imageContext
      ? messages.map((m, idx) =>
          idx === messages.length - 1
            ? {...m, image: {mimeType: imageContext.mimeType, data: imageContext.data}}
            : m,
        )
      : messages;

    const allowAutoSearch = req.body?.webSearch !== false;
    const shouldSearch = allowAutoSearch && needsGoogleSearch(latestMessage.text, hasUrls);

    const tools: InteractionTool[] = [];
    if (shouldSearch) {
      tools.push({type: 'google_search'});
    }
    if (hasUrls) {
      tools.push({type: 'url_context'});
    }

    const {model, thinkingLevel} = selectModelAndThinking(
      latestMessage.text,
      hasUrls,
      Boolean(messagesForText[messagesForText.length - 1]?.image),
      shouldSearch,
    );

    const steps = toInteractionSteps(messagesForText, combinedLatestUrls);
    const controller = new AbortController();
    const grounding = createGroundingAccumulator();
    let timedOut = false;

    const timeoutId = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, REQUEST_TIMEOUT_MS);

    res.on('close', () => {
      clearTimeout(timeoutId);
      if (!res.writableEnded) {
        controller.abort();
      }
    });

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    const readingLabel =
      combinedLatestUrls.length > 1 ? 'Reading websites...' : 'Reading website...';

    // Show immediate live status when automatic browsing or web search is triggered
    if (shouldSearch) {
      writeSseEvent(res, {type: 'status', label: 'Searching the web...'});
    } else if (hasUrls) {
      writeSseEvent(res, {type: 'status', label: readingLabel});
    }

    const runStreamWithModel = async (
      ai: GoogleGenAI,
      targetModel: string,
      targetThinking: 'minimal' | 'low',
      activeTools: InteractionTool[],
    ): Promise<{emittedText: boolean; streamError?: string}> => {
      const stream = await ai.interactions.create({
        model: targetModel,
        input: steps,
        system_instruction: SYSTEM_INSTRUCTION,
        generation_config: {thinking_level: targetThinking},
        ...(activeTools.length > 0 ? {tools: activeTools} : {}),
        stream: true,
        store: false,
      });

      let emittedText = false;
      for await (const event of stream) {
        if (controller.signal.aborted) {
          break;
        }

        if (event.event_type === 'step.delta') {
          const delta = event.delta as Record<string, unknown>;
          const deltaType = delta.type;

          if (deltaType === 'text' && typeof delta.text === 'string' && delta.text) {
            emittedText = true;
            writeSseEvent(res, {type: 'delta', text: delta.text});
          } else if (deltaType === 'text_annotation_delta') {
            grounding.addAnnotations(delta.annotations);
          } else if (deltaType === 'google_search_call') {
            grounding.markSearchUsed();
            const args = delta.arguments as Record<string, unknown> | undefined;
            grounding.addQueries(args?.queries);
            writeSseEvent(res, {type: 'status', label: 'Searching the web...'});
          } else if (deltaType === 'google_search_result') {
            grounding.markSearchUsed();
            grounding.addSearchResults(delta.result);
          } else if (deltaType === 'url_context_call') {
            grounding.markUrlContextUsed();
            writeSseEvent(res, {type: 'status', label: readingLabel});
          } else if (deltaType === 'url_context_result') {
            grounding.markUrlContextUsed();
            grounding.addUrlContextResults(delta.result);
          }
        } else if (event.event_type === 'interaction.completed') {
          const interactionSteps = (event.interaction as {steps?: unknown[]})?.steps ?? [];
          for (const rawStep of interactionSteps) {
            if (!rawStep || typeof rawStep !== 'object') continue;
            const step = rawStep as Record<string, unknown>;
            if (step.type === 'google_search_call') {
              grounding.markSearchUsed();
              const args = step.arguments as Record<string, unknown> | undefined;
              grounding.addQueries(args?.queries);
            } else if (step.type === 'google_search_result') {
              grounding.markSearchUsed();
              grounding.addSearchResults(step.result);
            } else if (step.type === 'url_context_result') {
              grounding.markUrlContextUsed();
              grounding.addUrlContextResults(step.result);
            } else if (step.type === 'model_output' && Array.isArray(step.content)) {
              for (const block of step.content) {
                if (block && typeof block === 'object') {
                  const b = block as Record<string, unknown>;
                  if (b.type === 'text') {
                    grounding.addAnnotations(b.annotations);
                  }
                }
              }
            }
          }
        } else if (event.event_type === 'error') {
          const errPayload = (event as {error?: {message?: string; code?: string | number}}).error;
          const rawMsg =
            errPayload?.message ||
            (typeof errPayload?.code !== 'undefined' ? `Upstream error (${errPayload.code})` : 'Stream error');
          return {emittedText, streamError: rawMsg};
        }
      }
      return {emittedText};
    };

    const runWithKeyRotation = async (
      targetModel: string,
      targetThinking: 'minimal' | 'low',
      activeTools: InteractionTool[],
    ): Promise<{emittedText: boolean; streamError?: string}> => {
      const hasSearchTool = activeTools.some((t) => t.type === 'google_search');
      const scope = hasSearchTool ? `${targetModel}:google_search` : targetModel;
      const triedKeys = new Set<string>();
      const maxAttempts = Math.max(1, configuredKeys.length);
      let lastError: unknown;

      for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
        if (controller.signal.aborted) {
          return {emittedText: false};
        }
        const resolved = resolveNextAiClient(triedKeys, scope);
        if (!resolved) {
          break;
        }
        triedKeys.add(resolved.apiKey);

        try {
          const outcome = await runStreamWithModel(
            resolved.client,
            targetModel,
            targetThinking,
            activeTools,
          );
          if (outcome.streamError && !outcome.emittedText && isQuotaOrRateLimitError(outcome.streamError)) {
            markKeyCooldown(resolved.apiKey, parseQuotaCooldownMs(outcome.streamError), scope);
            lastError = new Error(outcome.streamError);
            continue;
          }
          if (!outcome.streamError || outcome.emittedText) {
            markKeySuccess(resolved.apiKey, scope);
          }
          return outcome;
        } catch (err) {
          lastError = err;
          if (isQuotaOrRateLimitError(err)) {
            const msg = err instanceof Error ? err.message : String(err);
            markKeyCooldown(resolved.apiKey, parseQuotaCooldownMs(msg), scope);
            continue;
          }
          throw err;
        }
      }

      throw lastError ?? new Error('No healthy Gemini API key available.');
    };

    try {
      let result: {emittedText: boolean; streamError?: string};
      try {
        result = await runWithKeyRotation(model, thinkingLevel, tools);
      } catch (primaryErr) {
        // If search + url_context fails with quota, gracefully fall back to reading the URL(s) alone
        if (
          shouldSearch &&
          hasUrls &&
          !controller.signal.aborted &&
          isQuotaOrRateLimitError(primaryErr)
        ) {
          writeSseEvent(res, {type: 'status', label: readingLabel});
          result = await runWithKeyRotation(FAST_MODEL, 'minimal', [{type: 'url_context'}]);
        } else if (
          model !== FAST_MODEL &&
          !controller.signal.aborted &&
          isQuotaOrRateLimitError(primaryErr)
        ) {
          result = await runWithKeyRotation(FAST_MODEL, 'minimal', tools);
        } else {
          throw primaryErr;
        }
      }

      if (timedOut) {
        writeSseEvent(res, {
          type: 'error',
          message: 'The request timed out while waiting for a response. Please try again.',
        });
      } else if (!controller.signal.aborted) {
        if (result.streamError && !result.emittedText) {
          const {message} = sanitizeErrorMessage(new Error(result.streamError), {
            usedSearch: shouldSearch,
            usedUrlContext: hasUrls,
          });
          writeSseEvent(res, {type: 'error', message});
        } else {
          if (grounding.hasData()) {
            writeSseEvent(res, {type: 'grounding', grounding: grounding.toPayload()});
          }
          if (!result.emittedText) {
            writeSseEvent(res, {
              type: 'error',
              message: 'No response text was returned. Please try rephrasing your prompt.',
            });
          } else {
            writeSseEvent(res, {type: 'done'});
          }
        }
      }
    } catch (err) {
      if (timedOut) {
        writeSseEvent(res, {
          type: 'error',
          message: 'The request timed out while waiting for a response. Please try again.',
        });
      } else if (!controller.signal.aborted) {
        console.error('Gemini chat error:', err);
        const {message} = sanitizeErrorMessage(err, {
          usedSearch: shouldSearch,
          usedUrlContext: hasUrls,
        });
        writeSseEvent(res, {type: 'error', message});
      }
    } finally {
      clearTimeout(timeoutId);
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  app.post('/api/title', async (req: Request, res: Response) => {
    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim().slice(0, 240) : '';
    const resolved = resolveNextAiClient(undefined, FAST_MODEL);
    if (!resolved || !prompt) {
      res.json({title: ''});
      return;
    }

    try {
      const interaction = await resolved.client.interactions.create({
        model: FAST_MODEL,
        input: `3-5 word title only, no quotes or punctuation:\n${prompt}`,
        generation_config: {thinking_level: 'minimal'},
        store: false,
      });
      markKeySuccess(resolved.apiKey, FAST_MODEL);
      const rawTitle = (interaction.output_text ?? '')
        .replace(/^["'`]+|["'`]+$/g, '')
        .replace(/[.!?]+$/g, '')
        .trim()
        .slice(0, 60);
      res.json({title: rawTitle});
    } catch (err) {
      if (isQuotaOrRateLimitError(err)) {
        const msg = err instanceof Error ? err.message : String(err);
        markKeyCooldown(resolved.apiKey, parseQuotaCooldownMs(msg), FAST_MODEL);
      }
      res.json({title: ''});
    }
  });

  app.post('/api/image', async (req: Request, res: Response) => {
    const configuredKeys = getConfiguredApiKeys();
    if (configuredKeys.length === 0) {
      res.status(500).json({
        error: 'Gemini API key is not configured. Set GEMINI_API_KEYS or GOOGLE_GENERATIVE_AI_API_KEY in .env (or GEMINI_API_KEY in Settings > Secrets).',
      });
      return;
    }

    const rawPrompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
    if (!rawPrompt) {
      res.status(400).json({error: 'Please enter a prompt describing the image you want to create or edit.'});
      return;
    }
    if (rawPrompt.length > 1000) {
      res.status(400).json({error: 'Please keep your image prompt under 1,000 characters.'});
      return;
    }

    const rawStyle = typeof req.body?.style === 'string' ? req.body.style : 'Realistic';
    const style = Object.prototype.hasOwnProperty.call(IMAGE_STYLE_PROMPTS, rawStyle)
      ? rawStyle
      : detectStyleFromPrompt(rawPrompt, 'Realistic');

    const rawRatio = typeof req.body?.aspectRatio === 'string' ? req.body.aspectRatio : '1:1';
    const aspectRatio = (ALLOWED_ASPECT_RATIOS.has(rawRatio) ? rawRatio : '1:1') as
      | '1:1'
      | '16:9'
      | '9:16';

    let sourceImage: IncomingImage | undefined;
    if (req.body?.image && typeof req.body.image === 'object') {
      const img = req.body.image as Record<string, unknown>;
      const mimeType = typeof img.mimeType === 'string' ? img.mimeType.trim().toLowerCase() : '';
      const data = typeof img.data === 'string' ? img.data.trim() : '';
      if (!ALLOWED_IMAGE_MIME_TYPES.has(mimeType)) {
        res.status(400).json({error: 'Uploaded image must be PNG, JPEG, WebP, or GIF.'});
        return;
      }
      if (!data || data.length > MAX_IMAGE_BASE64_LENGTH) {
        res.status(400).json({error: 'Uploaded image must be smaller than 5 MB.'});
        return;
      }
      sourceImage = {mimeType, data};
    }

    const outcome = await executeGeminiImage(
      configuredKeys,
      rawPrompt,
      style,
      aspectRatio,
      sourceImage,
    );
    if (outcome.ok) {
      res.json({image: outcome.image, text: outcome.text});
      return;
    }
    res.status(outcome.status).json({error: outcome.error});
  });

  const isProd = process.env.NODE_ENV === 'production';
  const distPath = path.resolve(__dirname, 'dist');

  if (!isProd) {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distPath)) {
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Kairo AI server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
