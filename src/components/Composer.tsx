import {useEffect, useRef, useState, type ClipboardEvent, type DragEvent, type KeyboardEvent} from 'react';
import {
  Mic,
  MicOff,
  Paperclip,
  FileText,
  Send,
  Square,
  X,
} from 'lucide-react';
import type {ChatAttachment} from '../types/chat';

const ALLOWED_TYPES = new Set([
  'image/png', 'image/jpeg', 'image/webp', 'image/gif', 'application/pdf', 'text/csv',
]);
const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

interface ComposerProps {
  value: string;
  onChange: (value: string) => void;
  attachment: ChatAttachment | null;
  onAttachmentChange: (attachment: ChatAttachment | null) => void;
  attachmentHint?: string;
  focusTrigger?: number;
  onSend: () => void;
  onStop: () => void;
  isStreaming: boolean;
}

export function Composer({
  value,
  onChange,
  attachment,
  onAttachmentChange,
  attachmentHint,
  focusTrigger = 0,
  onSend,
  onStop,
  isStreaming,
}: ComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const baseValueRef = useRef('');

  const [uploadError, setUploadError] = useState<string | null>(null);
  const [micError, setMicError] = useState<string | null>(null);
  const [isListening, setIsListening] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [value]);

  useEffect(() => {
    if (focusTrigger > 0) {
      textareaRef.current?.focus();
    }
  }, [focusTrigger]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.abort();
      } catch {
        // Ignore cleanup errors
      }
      recognitionRef.current = null;
    };
  }, []);

  const readFile = (file: File) => {
    setUploadError(null);
    if (!ALLOWED_TYPES.has(file.type)) {
      setUploadError('Please attach a PNG, JPEG, WebP, or GIF image, or a PDF or CSV file.');
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setUploadError('Files must be smaller than 5 MB.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIndex = result.indexOf(',');
      if (commaIndex === -1) {
        setUploadError('Could not read the selected file.');
        return;
      }
      onAttachmentChange({
        name: file.name || 'image',
        mimeType: file.type,
        data: result.slice(commaIndex + 1),
      });
    };
    reader.onerror = () => {
        setUploadError('Could not read the selected file.');
    };
    reader.readAsDataURL(file);
  };

  const stopListening = () => {
    try {
      recognitionRef.current?.stop();
    } catch {
      // Ignore
    }
    setIsListening(false);
  };

  const toggleMicrophone = () => {
    setMicError(null);
    if (isListening) {
      stopListening();
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setMicError('Voice input is not supported in this browser.');
      return;
    }

    try {
      const recognition = new Ctor();
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.lang = navigator.language || 'en-US';
      baseValueRef.current = value.trim();

      recognition.onresult = (event) => {
        let transcript = '';
        for (let i = 0; i < event.results.length; i += 1) {
          transcript += event.results[i][0]?.transcript ?? '';
        }
        const cleaned = transcript.trim();
        const combined = baseValueRef.current
          ? `${baseValueRef.current} ${cleaned}`
          : cleaned;
        onChange(combined);
      };

      recognition.onerror = (event) => {
        if (event.error === 'not-allowed' || event.error === 'permission-denied') {
          setMicError('Microphone permission denied. Please allow access and try again.');
        } else if (event.error !== 'aborted' && event.error !== 'no-speech') {
          setMicError('Could not capture voice input. Please try again.');
        }
        setIsListening(false);
      };

      recognition.onend = () => {
        setIsListening(false);
        recognitionRef.current = null;
      };

      recognitionRef.current = recognition;
      setIsListening(true);
      recognition.start();
    } catch {
      setIsListening(false);
      setMicError('Could not start microphone input.');
    }
  };

  const handleSend = () => {
    if (isListening) {
      stopListening();
    }
    onSend();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      if (!isStreaming && (value.trim() || attachment)) {
        handleSend();
      }
    }
  };

  const handlePaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const items = event.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          event.preventDefault();
          readFile(file);
          return;
        }
      }
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer?.files?.[0];
    if (file) {
      readFile(file);
    }
  };

  const canSend = (value.trim().length > 0 || Boolean(attachment)) && !isStreaming;
  const feedbackMessage = uploadError || micError;

  return (
    <section className="shrink-0 bg-gradient-to-t from-[#f8f7fc] via-[#f8f7fc] to-transparent px-3 pt-2 pb-3.5 sm:px-5 sm:pb-4 dark:from-[#050505] dark:via-[#050505]/95 dark:to-transparent">
      <div
        className="mx-auto max-w-[780px]"
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
      >
        <div
          className={`rounded-2xl border bg-white/95 p-2 backdrop-blur-xl transition-all duration-150 dark:bg-[#0e0e18]/90 ${
            isDragging
              ? 'border-[#A855F7] shadow-[0_0_28px_rgba(120,0,255,0.35)] ring-1 ring-[#A855F7]/40'
              : 'border-[#ded4ed] focus-within:border-[#7800FF] focus-within:shadow-[0_0_28px_rgba(120,0,255,0.22)] dark:border-white/12 dark:focus-within:border-[#A855F7]/65 dark:focus-within:shadow-[0_0_32px_rgba(120,0,255,0.28)]'
          }`}
        >
          {attachment ? (
            <div className="mb-2 flex flex-wrap items-center gap-2 px-2 pt-1">
              <div className="relative inline-flex items-center gap-2.5 rounded-xl border border-[#e8e1f2] bg-[#f8f7fc] p-1.5 pr-3 dark:border-[#A855F7]/25 dark:bg-[#171428]">
                {attachment.mimeType.startsWith('image/') ? (
                  <img
                    src={`data:${attachment.mimeType};base64,${attachment.data}`}
                    alt={attachment.name}
                    referrerPolicy="no-referrer"
                    className="h-11 w-11 rounded-lg object-cover"
                  />
                ) : (
                  <span className="flex h-11 w-11 items-center justify-center rounded-lg bg-[#eee5ff] text-[#7800FF] dark:bg-[#7800FF]/20 dark:text-[#d8b4fe]">
                    <FileText className="h-5 w-5" />
                  </span>
                )}
                <div className="min-w-0">
                  <span className="block max-w-[180px] truncate text-xs font-medium text-[#3b3252] dark:text-[#ece9f7]">
                    {attachment.name}
                  </span>
                  <span className="block text-[11px] text-[#7800FF] dark:text-[#c084fc]">
                    {attachmentHint || (attachment.mimeType.startsWith('image/') ? 'Ready to analyze or edit' : 'Ready to analyze')}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onAttachmentChange(null)}
                  className="ml-1 flex h-5 w-5 cursor-pointer items-center justify-center rounded-full bg-[#e3daf3] text-[#4a3e63] transition-colors hover:bg-[#d1c3eb] dark:bg-white/15 dark:text-white dark:hover:bg-white/25"
                  aria-label="Remove attached file"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            </div>
          ) : null}

          <div className="flex items-end gap-1.5">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif,application/pdf,text/csv,.csv"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) readFile(file);
                event.target.value = '';
              }}
            />

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className={`mb-0.5 flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A855F7]/50 ${
                attachment
                  ? 'bg-[#eee5ff] text-[#7800FF] dark:bg-[#7800FF]/25 dark:text-[#d8b4fe]'
                  : 'text-[#6e6480] hover:bg-[#f2ecfb] hover:text-[#7800FF] dark:text-[#9c9cb5] dark:hover:bg-white/8 dark:hover:text-[#c084fc]'
              }`}
              aria-label="Attach file"
              title="Attach image, PDF, or CSV"
            >
              <Paperclip className="h-[18px] w-[18px]" />
            </button>

            <button
              type="button"
              onClick={toggleMicrophone}
              className={`mb-0.5 flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A855F7]/50 ${
                isListening
                  ? 'animate-pulse bg-gradient-to-r from-[#7800FF] to-[#A855F7] text-white shadow-[0_0_18px_rgba(168,85,247,0.6)]'
                  : 'text-[#6e6480] hover:bg-[#f2ecfb] hover:text-[#7800FF] dark:text-[#9c9cb5] dark:hover:bg-white/8 dark:hover:text-[#c084fc]'
              }`}
              aria-label={isListening ? 'Stop voice input' : 'Voice input'}
              aria-pressed={isListening}
              title={isListening ? 'Stop voice input' : 'Speak your message'}
            >
              {isListening ? (
                <MicOff className="h-[18px] w-[18px]" />
              ) : (
                <Mic className="h-[18px] w-[18px]" />
              )}
            </button>

            <textarea
              ref={textareaRef}
              rows={1}
              value={value}
              onChange={(event) => onChange(event.target.value)}
              onKeyDown={handleKeyDown}
              onPaste={handlePaste}
              placeholder={
                isListening
                  ? 'Listening...'
                  : attachment
                    ? attachment.mimeType.startsWith('image/')
                      ? 'Ask about this image or describe edits...'
                      : 'Ask about this file...'
                    : 'Message Kairo AI...'
              }
              className="max-h-[180px] min-h-[42px] flex-1 resize-none bg-transparent py-2.5 pl-1 text-[15px] leading-snug text-[#211b31] placeholder:text-[#8e849e] focus:outline-none dark:text-white dark:placeholder:text-[#777792]"
              aria-label="Message Kairo AI"
            />

            {isStreaming ? (
              <button
                type="button"
                onClick={onStop}
                className="mb-0.5 inline-flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-[#A855F7]/40 bg-[#171126] px-4 text-sm font-semibold text-white transition-all hover:bg-[#23193b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A855F7] whitespace-nowrap dark:bg-gradient-to-r dark:from-[#7800FF] dark:to-[#A855F7]"
                aria-label="Stop generating"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
                <span className="hidden sm:inline">Stop</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSend}
                disabled={!canSend}
                className="mb-0.5 inline-flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#7800FF] to-[#A855F7] px-4 text-sm font-semibold text-white shadow-[0_0_20px_rgba(120,0,255,0.38)] transition-all hover:shadow-[0_0_28px_rgba(168,85,247,0.55)] hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A855F7] disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none whitespace-nowrap"
                aria-label="Send message"
              >
                <span className="hidden sm:inline">Send</span>
                <Send className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {feedbackMessage ? (
          <p className="mt-1.5 px-1 text-center text-xs text-red-600 dark:text-red-300">
            {feedbackMessage}
          </p>
        ) : (
          <p className="mt-2 text-center text-[11px] text-[#8d849c] dark:text-[#6f6f87]">
            Kairo AI can make mistakes. Verify important information.
          </p>
        )}
      </div>
    </section>
  );
}
