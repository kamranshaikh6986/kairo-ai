import type {
  ChatMessage,
  GeneratedImageData,
  GroundingMetadata,
  ImageAspectRatio,
  ImageStyle,
} from '../types/chat';

export interface StreamOptions {
  webSearch?: boolean;
  urls?: string[];
}

export interface StreamCallbacks {
  onDelta: (text: string) => void;
  onStatus?: (label: string) => void;
  onGrounding?: (grounding: GroundingMetadata) => void;
  onImagePending?: (meta: {
    style: ImageStyle;
    aspectRatio: ImageAspectRatio;
    isEdit?: boolean;
    prompt: string;
  }) => void;
  onImage?: (image: GeneratedImageData, caption?: string) => void;
  onDone: () => void;
  onError: (message: string) => void;
}

const CLIENT_TIMEOUT_MS = 70_000;
const CLIENT_HISTORY_LIMIT = 12;

// The web app can use relative API URLs. The Android build must point to the
// separately hosted Express server because server.ts is not bundled into the APK.
const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

function apiUrl(path: string): string {
  return `${API_BASE_URL}${path}`;
}

function findLatestImageContext(messages: ChatMessage[]) {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const msg = messages[i];
    if (msg.error) continue;
    if (msg.generatedImage) {
      return {
        mimeType: msg.generatedImage.mimeType,
        data: msg.generatedImage.data,
        prompt: msg.generatedImage.prompt,
        style: msg.generatedImage.style,
        aspectRatio: msg.generatedImage.aspectRatio,
        source: 'generated' as const,
      };
    }
    if (msg.attachment?.mimeType.startsWith('image/')) {
      // Skip the very latest user message attachment since it is already sent directly on that message
      if (i === messages.length - 1 && msg.role === 'user') continue;
      return {
        mimeType: msg.attachment.mimeType,
        data: msg.attachment.data,
        prompt: msg.text || undefined,
        source: 'uploaded' as const,
      };
    }
  }
  return undefined;
}

export async function streamChatReply(
  messages: ChatMessage[],
  options: StreamOptions,
  callbacks: StreamCallbacks,
  signal: AbortSignal,
): Promise<void> {
  const recentMessages = messages
    .filter(
      (msg) =>
        !msg.error &&
        (msg.text.trim().length > 0 ||
          msg.attachment ||
          msg.generatedImage ||
          (msg.urls?.length ?? 0) > 0),
    )
    .slice(-CLIENT_HISTORY_LIMIT);

  const imageContext = findLatestImageContext(recentMessages);

  const payload = {
    ...(typeof options.webSearch === 'boolean' ? {webSearch: options.webSearch} : {}),
    urls: options.urls && options.urls.length > 0 ? options.urls : undefined,
    imageContext,
    messages: recentMessages
      .filter(
        (msg) =>
          msg.text.trim().length > 0 || msg.attachment || (msg.urls?.length ?? 0) > 0,
      )
      .map((msg, idx, arr) => {
        const distanceFromEnd = arr.length - 1 - idx;
        return {
          role: msg.role,
          text: msg.text,
          urls: msg.urls && msg.urls.length > 0 ? msg.urls : undefined,
          image:
            msg.attachment?.mimeType.startsWith('image/') && distanceFromEnd <= 2
              ? {
                  mimeType: msg.attachment.mimeType,
                  data: msg.attachment.data,
                }
              : undefined,
          document:
            msg.attachment &&
            !msg.attachment.mimeType.startsWith('image/') &&
            distanceFromEnd <= 2
              ? {
                  mimeType: msg.attachment.mimeType,
                  data: msg.attachment.data,
                }
              : undefined,
        };
      }),
  };

  const requestController = new AbortController();
  let timedOut = false;
  const timeoutId = window.setTimeout(() => {
    timedOut = true;
    requestController.abort();
  }, CLIENT_TIMEOUT_MS);

  const onExternalAbort = () => requestController.abort();
  signal.addEventListener('abort', onExternalAbort, {once: true});

  let response: Response;
  try {
    response = await fetch(apiUrl('/api/chat'), {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(payload),
      signal: requestController.signal,
    });
  } catch (err) {
    window.clearTimeout(timeoutId);
    signal.removeEventListener('abort', onExternalAbort);
    if (timedOut) {
      callbacks.onError('The request timed out. Please check your connection and try again.');
      return;
    }
    if (signal.aborted) return;
    callbacks.onError(
      err instanceof Error && err.message
        ? `Unable to reach Kairo AI (${err.message}).`
        : 'Unable to reach Kairo AI. Please check your connection and try again.',
    );
    return;
  }

  if (!response.ok) {
    window.clearTimeout(timeoutId);
    signal.removeEventListener('abort', onExternalAbort);
    let message = 'Kairo AI could not process your request right now.';
    try {
      const data = (await response.json()) as {error?: string};
      if (data?.error) message = data.error;
    } catch {
      // Fallback to default message
    }
    callbacks.onError(message);
    return;
  }

  if (!response.body) {
    window.clearTimeout(timeoutId);
    signal.removeEventListener('abort', onExternalAbort);
    callbacks.onError('Streaming is not supported in this browser response.');
    return;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finished = false;

  try {
    while (true) {
      const {done, value} = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, {stream: true});
      const events = buffer.split('\n\n');
      buffer = events.pop() ?? '';

      for (const rawEvent of events) {
        const line = rawEvent
          .split('\n')
          .find((entry) => entry.startsWith('data: '));
        if (!line) continue;

        let parsed: {
          type?: string;
          text?: string;
          label?: string;
          style?: ImageStyle;
          aspectRatio?: ImageAspectRatio;
          isEdit?: boolean;
          prompt?: string;
          image?: GeneratedImageData;
          grounding?: GroundingMetadata;
          message?: string;
        };
        try {
          parsed = JSON.parse(line.slice(6));
        } catch {
          continue;
        }

        if (parsed.type === 'delta' && typeof parsed.text === 'string') {
          callbacks.onDelta(parsed.text);
        } else if (parsed.type === 'status' && typeof parsed.label === 'string') {
          callbacks.onStatus?.(parsed.label);
        } else if (parsed.type === 'image_pending' && parsed.style && parsed.aspectRatio) {
          callbacks.onImagePending?.({
            style: parsed.style,
            aspectRatio: parsed.aspectRatio,
            isEdit: Boolean(parsed.isEdit),
            prompt: parsed.prompt || '',
          });
        } else if (parsed.type === 'image' && parsed.image) {
          callbacks.onImage?.(parsed.image, parsed.text);
        } else if (parsed.type === 'grounding' && parsed.grounding) {
          callbacks.onGrounding?.(parsed.grounding);
        } else if (parsed.type === 'error') {
          finished = true;
          callbacks.onError(
            parsed.message || 'An error occurred while generating a response.',
          );
          return;
        } else if (parsed.type === 'done') {
          finished = true;
          callbacks.onDone();
          return;
        }
      }
    }

    if (!finished && !signal.aborted) {
      callbacks.onDone();
    }
  } catch (err) {
    if (timedOut) {
      callbacks.onError('The request timed out while streaming the response. Please try again.');
      return;
    }
    if (signal.aborted) return;
    callbacks.onError(
      err instanceof Error && err.message
        ? `Stream interrupted (${err.message}).`
        : 'Connection interrupted while streaming the response.',
    );
  } finally {
    window.clearTimeout(timeoutId);
    signal.removeEventListener('abort', onExternalAbort);
    reader.releaseLock();
  }
}

export async function generateConversationTitle(prompt: string): Promise<string> {
  try {
    const response = await fetch(apiUrl('/api/title'), {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({prompt}),
    });
    if (!response.ok) return '';
    const data = (await response.json()) as {title?: string};
    return typeof data?.title === 'string' ? data.title.trim() : '';
  } catch {
    return '';
  }
}

export interface ImageGenerationParams {
  prompt: string;
  style: import('../types/chat').ImageStyle;
  aspectRatio: import('../types/chat').ImageAspectRatio;
  image?: {
    mimeType: string;
    data: string;
  };
}

export interface ImageGenerationResponse {
  image?: {
    mimeType: string;
    data: string;
  };
  text?: string;
  error?: string;
}

const IMAGE_TIMEOUT_MS = 65_000;

export async function generateOrEditImage(
  params: ImageGenerationParams,
  signal: AbortSignal,
): Promise<ImageGenerationResponse> {
  const requestController = new AbortController();
  let timedOut = false;
  const timeoutId = window.setTimeout(() => {
    timedOut = true;
    requestController.abort();
  }, IMAGE_TIMEOUT_MS);

  const onExternalAbort = () => requestController.abort();
  signal.addEventListener('abort', onExternalAbort, {once: true});

  try {
    const response = await fetch(apiUrl('/api/image'), {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(params),
      signal: requestController.signal,
    });

    const data = (await response.json().catch(() => ({}))) as ImageGenerationResponse;
    if (!response.ok) {
      return {
        error:
          data?.error ||
          'Kairo AI could not generate the image right now. Please try again.',
      };
    }

    if (!data?.image?.data) {
      return {
        error: data?.error || 'No image was returned. Please try a different prompt.',
      };
    }

    return data;
  } catch (err) {
    if (timedOut) {
      return {error: 'Image generation timed out. Please try again.'};
    }
    if (signal.aborted) {
      return {error: 'ABORTED'};
    }
    return {
      error:
        err instanceof Error && err.message
          ? `Unable to reach Kairo AI (${err.message}).`
          : 'Unable to reach Kairo AI. Please check your connection and try again.',
    };
  } finally {
    window.clearTimeout(timeoutId);
    signal.removeEventListener('abort', onExternalAbort);
  }
}
