import type {Conversation, ThemeMode} from '../types/chat';

const CONVERSATIONS_KEY = 'kairo_ai_conversations_v1';
const ACTIVE_ID_KEY = 'kairo_ai_active_id_v1';
const THEME_KEY = 'kairo_ai_theme_v2';

export function loadConversations(): Conversation[] {
  try {
    const raw = window.localStorage.getItem(CONVERSATIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is Conversation =>
        Boolean(item) &&
        typeof item.id === 'string' &&
        typeof item.title === 'string' &&
        Array.isArray(item.messages),
    );
  } catch {
    return [];
  }
}

export function saveConversations(conversations: Conversation[]): void {
  try {
    window.localStorage.setItem(CONVERSATIONS_KEY, JSON.stringify(conversations));
  } catch {
    // If localStorage quota is exceeded (e.g., many attached or generated images), strip raw image data from older threads and retry once.
    try {
      const compact = conversations.map((conv, index) => ({
        ...conv,
        messages: conv.messages.map((msg) => {
          if (index <= 1) return msg;
          return {
            ...msg,
            attachment: undefined,
            generatedImage: undefined,
            imageRequest: msg.imageRequest
              ? {...msg.imageRequest, sourceImage: undefined}
              : undefined,
          };
        }),
      }));
      window.localStorage.setItem(CONVERSATIONS_KEY, JSON.stringify(compact));
    } catch {
      // Ignore storage failure silently so active chat stays usable
    }
  }
}

export function loadActiveConversationId(): string | null {
  try {
    return window.localStorage.getItem(ACTIVE_ID_KEY);
  } catch {
    return null;
  }
}

export function saveActiveConversationId(id: string | null): void {
  try {
    if (id) {
      window.localStorage.setItem(ACTIVE_ID_KEY, id);
    } else {
      window.localStorage.removeItem(ACTIVE_ID_KEY);
    }
  } catch {
    // Ignore
  }
}

export function loadTheme(): ThemeMode {
  try {
    const saved = window.localStorage.getItem(THEME_KEY);
    if (saved === 'light' || saved === 'dark') {
      return saved;
    }
  } catch {
    // Ignore
  }
  return 'dark';
}

export function saveTheme(theme: ThemeMode): void {
  try {
    window.localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Ignore
  }
}

export function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}
