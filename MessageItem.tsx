import {memo, useState} from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  FileText,
  Globe,
  Link2,
  Maximize2,
  Pencil,
  RotateCcw,
  Search,
} from 'lucide-react';
import type {ChatMessage, GeneratedImageData, ImageAspectRatio} from '../types/chat';
import {KairoLogo} from './KairoLogo';
import {MarkdownContent} from './MarkdownContent';
import {SourcesSection} from './SourcesSection';

interface MessageItemProps {
  message: ChatMessage;
  isStreaming?: boolean;
  isLastAssistant?: boolean;
  onRetry?: () => void;
  onRegenerate?: () => void;
  onEditGeneratedImage?: (image: GeneratedImageData) => void;
  onPreviewImage?: (image: GeneratedImageData) => void;
}

function formatTime(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  });
}

function getShortHost(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, '');
  } catch {
    return rawUrl;
  }
}

function getAspectClass(ratio: ImageAspectRatio): string {
  if (ratio === '16:9') return 'aspect-video max-w-[520px]';
  if (ratio === '9:16') return 'aspect-[9/16] max-w-[280px]';
  return 'aspect-square max-w-[380px]';
}

function triggerDownload(image: GeneratedImageData): void {
  const ext = image.mimeType.includes('jpeg')
    ? 'jpg'
    : image.mimeType.includes('webp')
      ? 'webp'
      : 'png';
  const slug = image.prompt
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 36);
  const link = document.createElement('a');
  link.href = `data:${image.mimeType};base64,${image.data}`;
  link.download = `kairo-ai-${slug || 'image'}.${ext}`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export const MessageItem = memo(function MessageItem({
  message,
  isStreaming = false,
  isLastAssistant = false,
  onRetry,
  onRegenerate,
  onEditGeneratedImage,
  onPreviewImage,
}: MessageItemProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    if (!message.text) return;
    try {
      await navigator.clipboard.writeText(message.text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  if (message.role === 'user') {
    return (
      <div className="kairo-msg-enter group flex flex-col items-end">
        <div className="max-w-[85%] rounded-2xl rounded-br-sm border border-[#7800FF]/25 bg-[#eee5ff] px-4 py-3 text-[15px] leading-relaxed text-[#1a132c] backdrop-blur-xl sm:px-5 sm:py-3.5 dark:border-[#A855F7]/30 dark:bg-gradient-to-br dark:from-[#7800FF]/28 dark:to-[#A855F7]/18 dark:text-white dark:shadow-[0_0_24px_rgba(120,0,255,0.14)]">
          {message.attachment ? (
            message.attachment.mimeType.startsWith('image/') ? (
              <div className="mb-2.5 overflow-hidden rounded-xl border border-[#d8c8f5] bg-white dark:border-[#A855F7]/25 dark:bg-[#0b0b12]">
                <img
                  src={`data:${message.attachment.mimeType};base64,${message.attachment.data}`}
                  alt={message.attachment.name || 'Attached image'}
                  referrerPolicy="no-referrer"
                  className="max-h-64 w-auto max-w-full object-contain"
                />
              </div>
            ) : (
              <div className="mb-2.5 inline-flex max-w-full items-center gap-2 rounded-xl border border-[#d8c8f5] bg-white/80 px-3 py-2 dark:border-[#A855F7]/25 dark:bg-[#0b0b12]/70">
                <FileText className="h-4 w-4 shrink-0 text-[#7800FF] dark:text-[#c084fc]" />
                <span className="truncate text-sm">{message.attachment.name}</span>
              </div>
            )
          ) : null}

          {message.urls && message.urls.length > 0 ? (
            <div className="mb-2 flex flex-col gap-1.5">
              {message.urls.map((url) => (
                <a
                  key={url}
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-[#d5c3f5] bg-white/80 px-2.5 py-1.5 text-xs font-medium text-[#5e2ab0] transition-colors hover:border-[#7800FF] hover:bg-white dark:border-[#A855F7]/35 dark:bg-black/40 dark:text-[#e9d5ff] dark:hover:border-[#A855F7]"
                >
                  <Link2 className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{getShortHost(url)}</span>
                </a>
              ))}
            </div>
          ) : null}

          {message.text ? (
            <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{message.text}</p>
          ) : null}

          {message.imageRequest ? (
            <div className="mt-2 flex items-center gap-2 text-[11px] text-[#5e2ab0] dark:text-[#d8b4fe]/90">
              <span>{message.imageRequest.style}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{message.imageRequest.aspectRatio}</span>
              {message.imageRequest.sourceImage ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Image edit</span>
                </>
              ) : null}
            </div>
          ) : null}
        </div>
        <div className="mt-1.5 flex items-center gap-2.5 pr-1 text-[11px] text-[#8d849c] opacity-0 transition-opacity duration-150 group-hover:opacity-100 focus-within:opacity-100 dark:text-[#7e7e99]">
          <span className="tabular-nums">{formatTime(message.createdAt)}</span>
          {message.text ? (
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 transition-colors hover:bg-[#ece5f7] hover:text-[#211b31] dark:hover:bg-white/10 dark:hover:text-white"
              aria-label="Copy message"
            >
              {copied ? <Check className="h-3 w-3 text-[#A855F7]" /> : <Copy className="h-3 w-3" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div className="kairo-msg-enter group flex items-start gap-3">
      <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#A855F7]/25 bg-[#0B0B12] p-0.5 shadow-[0_0_16px_rgba(120,0,255,0.22)]">
        <KairoLogo
          size={30}
          glow={isStreaming || Boolean(message.imagePending) ? 'none' : 'sm'}
          thinking={isStreaming || Boolean(message.imagePending)}
          blend
          alt="Kairo AI"
        />
      </div>

      <div className="min-w-0 max-w-[calc(100%-3rem)] flex-1 sm:max-w-[85%]">
        <div className="rounded-2xl rounded-tl-sm border border-[#e8e1f2] bg-white/95 px-4 py-3.5 text-[#1f1a2d] backdrop-blur-xl sm:px-5 sm:py-4 dark:border-white/10 dark:bg-[#0f0f19]/85 dark:text-[#f1effa] dark:shadow-[0_0_24px_rgba(0,0,0,0.45)]">
          {message.error ? (
            <div className="flex flex-col gap-3">
              <div className="flex items-start gap-2.5 text-sm text-red-600 dark:text-red-300">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <p className="leading-relaxed">{message.error}</p>
              </div>
              {onRetry ? (
                <div>
                  <button
                    type="button"
                    onClick={onRetry}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#e8e1f2] bg-[#f8f7fc] px-3 py-1.5 text-xs font-medium text-[#211b31] transition-colors hover:border-[#7800FF] hover:text-[#7800FF] dark:border-[#A855F7]/30 dark:bg-[#171326] dark:text-white dark:hover:border-[#A855F7]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Try again</span>
                  </button>
                </div>
              ) : null}
            </div>
          ) : message.imagePending ? (
            <div className="space-y-3">
              <div
                className={`relative flex w-full flex-col items-center justify-center overflow-hidden rounded-xl border border-[#A855F7]/25 bg-gradient-to-br from-[#0b0b14] via-[#150e28] to-[#0b0b14] ${getAspectClass(message.imagePending.aspectRatio)}`}
              >
                <div
                  aria-hidden="true"
                  className="kairo-aura-pulse absolute inset-6 rounded-full bg-radial from-[#7800FF]/35 via-[#A855F7]/15 to-transparent blur-2xl"
                />
                <KairoLogo size={54} thinking blend className="relative z-10 mb-3" />
                <span className="relative z-10 text-sm font-medium text-white">
                  {message.imagePending.isEdit ? 'Editing your image...' : 'Generating your image...'}
                </span>
                <span className="relative z-10 mt-1 text-xs text-[#a8a8c2]">
                  {message.imagePending.style} · {message.imagePending.aspectRatio}
                </span>
              </div>
            </div>
          ) : message.generatedImage ? (
            <div className="space-y-3">
              <div className="group/img relative inline-block w-full overflow-hidden rounded-xl border border-[#e8e1f2] bg-[#07070d] dark:border-[#A855F7]/25">
                <img
                  src={`data:${message.generatedImage.mimeType};base64,${message.generatedImage.data}`}
                  alt={message.generatedImage.prompt}
                  referrerPolicy="no-referrer"
                  onClick={() => onPreviewImage?.(message.generatedImage!)}
                  className="block max-h-[520px] w-full cursor-zoom-in object-contain"
                />
                {onPreviewImage ? (
                  <button
                    type="button"
                    onClick={() => onPreviewImage(message.generatedImage!)}
                    className="absolute top-2.5 right-2.5 flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-white/15 bg-black/65 text-white opacity-0 backdrop-blur-md transition-opacity group-hover/img:opacity-100 hover:bg-black/85"
                    aria-label="View full size"
                    title="View full size"
                  >
                    <Maximize2 className="h-4 w-4" />
                  </button>
                ) : null}
              </div>

              {message.text ? (
                <p className="text-sm leading-relaxed text-[#584f69] dark:text-[#c7c7dc]">
                  {message.text}
                </p>
              ) : null}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                <div className="flex items-center gap-2 text-xs text-[#736982] dark:text-[#9898b0]">
                  <span>{message.generatedImage.style}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{message.generatedImage.aspectRatio}</span>
                  <span aria-hidden="true">·</span>
                  <span>{message.generatedImage.isEdit ? 'Edited' : 'Generated'}</span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => triggerDownload(message.generatedImage!)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#d8c8f5] bg-[#f8f7fc] px-2.5 py-1.5 text-xs font-medium text-[#5e2ab0] transition-colors hover:border-[#7800FF] hover:bg-[#eee5ff] dark:border-[#A855F7]/30 dark:bg-[#171326] dark:text-[#e9d5ff] dark:hover:border-[#A855F7] dark:hover:bg-[#7800FF]/25"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Download</span>
                  </button>

                  {onEditGeneratedImage ? (
                    <button
                      type="button"
                      onClick={() => onEditGeneratedImage(message.generatedImage!)}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#e8e1f2] bg-[#f8f7fc] px-2.5 py-1.5 text-xs font-medium text-[#3b3252] transition-colors hover:border-[#7800FF] hover:text-[#7800FF] dark:border-white/12 dark:bg-[#141422] dark:text-[#d4d4e8] dark:hover:border-[#A855F7] dark:hover:text-white"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      <span>Edit</span>
                    </button>
                  ) : null}

                  {onRegenerate ? (
                    <button
                      type="button"
                      onClick={onRegenerate}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#e8e1f2] bg-[#f8f7fc] px-2.5 py-1.5 text-xs font-medium text-[#3b3252] transition-colors hover:border-[#7800FF] hover:text-[#7800FF] dark:border-white/12 dark:bg-[#141422] dark:text-[#d4d4e8] dark:hover:border-[#A855F7] dark:hover:text-white"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Regenerate</span>
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
          ) : isStreaming && !message.text ? (
            <div
              className="flex items-center gap-2.5 py-1.5"
              aria-label={message.statusLabel || 'Kairo AI is thinking'}
            >
              <div className="flex items-center gap-1.5">
                <span className="kairo-dot h-2 w-2 rounded-full bg-gradient-to-b from-[#A855F7] to-[#7800FF]" />
                <span className="kairo-dot h-2 w-2 rounded-full bg-gradient-to-b from-[#A855F7] to-[#7800FF]" />
                <span className="kairo-dot h-2 w-2 rounded-full bg-gradient-to-b from-[#A855F7] to-[#7800FF]" />
              </div>
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6f6582] dark:text-[#a8a8c2]">
                {message.statusLabel ? (
                  <>
                    {message.statusLabel.toLowerCase().includes('search') ? (
                      <Search className="h-3.5 w-3.5 text-[#A855F7]" />
                    ) : (
                      <Globe className="h-3.5 w-3.5 text-[#A855F7]" />
                    )}
                    <span>{message.statusLabel}</span>
                  </>
                ) : (
                  <span>Thinking...</span>
                )}
              </span>
            </div>
          ) : (
            <>
              <MarkdownContent content={message.text} isStreaming={isStreaming} />
              {!isStreaming && message.grounding ? (
                <SourcesSection grounding={message.grounding} />
              ) : null}
            </>
          )}
        </div>

        {!isStreaming && !message.error && !message.generatedImage && !message.imagePending && message.text ? (
          <div className="mt-1.5 flex items-center gap-2.5 pl-1 text-[11px] text-[#8d849c] opacity-0 transition-opacity duration-150 group-hover:opacity-100 focus-within:opacity-100 dark:text-[#7e7e99]">
            <span className="tabular-nums">{formatTime(message.createdAt)}</span>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 transition-colors hover:bg-[#ece5f7] hover:text-[#211b31] dark:hover:bg-white/10 dark:hover:text-white"
              aria-label="Copy response"
            >
              {copied ? <Check className="h-3 w-3 text-[#A855F7]" /> : <Copy className="h-3 w-3" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
            {isLastAssistant && onRegenerate ? (
              <button
                type="button"
                onClick={onRegenerate}
                className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 transition-colors hover:bg-[#ece5f7] hover:text-[#211b31] dark:hover:bg-white/10 dark:hover:text-white"
                aria-label="Regenerate response"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Regenerate</span>
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
});
