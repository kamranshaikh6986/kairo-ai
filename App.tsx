import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {ArrowDown, Download, Menu, PanelLeftOpen, Plus, X} from 'lucide-react';
import {Composer} from './components/Composer';
import {KairoLogo} from './components/KairoLogo';
import {MessageItem} from './components/MessageItem';
import {SettingsModal} from './components/SettingsModal';
import {Sidebar} from './components/Sidebar';
import {WelcomeView} from './components/WelcomeView';
import type {
  ChatAttachment,
  ChatMessage,
  Conversation,
  GeneratedImageData,
  ImageAspectRatio,
  ImageStyle,
  ThemeMode,
} from './types/chat';
import {generateConversationTitle, generateOrEditImage, streamChatReply} from './utils/chatApi';
import {
  createId,
  loadActiveConversationId,
  loadConversations,
  loadTheme,
  saveActiveConversationId,
  saveConversations,
  saveTheme,
} from './utils/storage';

const QUICK_URL_REGEX = /https?:\/\/[^\s<>"')\]]+/gi;
const QUICK_BARE_DOMAIN_REGEX =
  /(^|[\s(,;:])((?:www\.)?[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*\.(?:com|org|net|io|dev|ai|edu|gov|info|app|xyz|tech|news|blog|co\.uk|co\.in|ac\.uk)(?:\/[^\s<>"')\]]*)?)/gi;

function extractPreviewUrls(text: string): string[] {
  const unique = new Set<string>();
  const add = (raw: string) => {
    let cleaned = raw.trim().replace(/[.,;:!?)]+$/, '');
    if (!cleaned) return;
    if (!/^https?:\/\//i.test(cleaned)) cleaned = `https://${cleaned}`;
    try {
      const parsed = new URL(cleaned);
      if ((parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.hostname.includes('.')) {
        unique.add(parsed.toString());
      }
    } catch {
      // Ignore malformed URLs
    }
  };
  for (const m of text.match(QUICK_URL_REGEX) ?? []) add(m);
  let bare: RegExpExecArray | null;
  QUICK_BARE_DOMAIN_REGEX.lastIndex = 0;
  while ((bare = QUICK_BARE_DOMAIN_REGEX.exec(text)) !== null) {
    const prefix = bare[1] ?? '';
    const candidate = bare[2] ?? '';
    const idx = bare.index + prefix.length;
    if (idx > 0 && text[idx - 1] === '@') continue;
    if (idx >= 7 && /:\/\/$/i.test(text.slice(idx - 7, idx))) continue;
    add(candidate);
  }
  return Array.from(unique).slice(0, 10);
}

function fallbackTitle(
  text: string,
  attachment: ChatAttachment | null,
  urls: string[],
): string {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned && urls.length > 0) {
    try {
      const host = new URL(urls[0]).hostname.replace(/^www\./, '');
      return urls.length > 1 ? `Compare ${urls.length} webpages` : `Summary of ${host}`;
    } catch {
      return 'Webpage summary';
    }
  }
  if (!cleaned && attachment) {
    return attachment.name || 'Image conversation';
  }
  if (cleaned.length <= 42) return cleaned;
  return `${cleaned.slice(0, 42).trimEnd()}…`;
}

function downloadImage(image: GeneratedImageData): void {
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

export default function App() {
  const [conversations, setConversations] = useState<Conversation[]>(() => loadConversations());
  const [activeId, setActiveId] = useState<string | null>(() => {
    const saved = loadActiveConversationId();
    const list = loadConversations();
    return saved && list.some((c) => c.id === saved) ? saved : null;
  });
  const [theme, setTheme] = useState<ThemeMode>(() => loadTheme());
  const [input, setInput] = useState('');
  const [attachment, setAttachment] = useState<ChatAttachment | null>(null);
  const [attachmentHint, setAttachmentHint] = useState<string | undefined>(undefined);
  const [focusTrigger, setFocusTrigger] = useState(0);
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingMessageId, setStreamingMessageId] = useState<string | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [previewImage, setPreviewImage] = useState<GeneratedImageData | null>(null);
  const [showScrollBottom, setShowScrollBottom] = useState(false);

  const chatAreaRef = useRef<HTMLDivElement>(null);
  const shouldAutoScrollRef = useRef(true);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (isStreaming) return;
    const timer = window.setTimeout(() => {
      saveConversations(conversations);
    }, 150);
    return () => window.clearTimeout(timer);
  }, [conversations, isStreaming]);

  useEffect(() => {
    saveActiveConversationId(activeId);
  }, [activeId]);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    saveTheme(theme);
  }, [theme]);

  useEffect(() => {
    if (!previewImage) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPreviewImage(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [previewImage]);

  const activeConversation = useMemo(
    () => conversations.find((conv) => conv.id === activeId) ?? null,
    [conversations, activeId],
  );

  const activeMessages = activeConversation?.messages ?? [];
  const hasSavedChats = conversations.some((conv) => conv.messages.length > 0);

  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'smooth') => {
    const el = chatAreaRef.current;
    if (!el) return;
    el.scrollTo({top: el.scrollHeight, behavior});
    shouldAutoScrollRef.current = true;
    setShowScrollBottom(false);
  }, []);

  useEffect(() => {
    if (shouldAutoScrollRef.current) {
      const el = chatAreaRef.current;
      if (el) {
        el.scrollTop = el.scrollHeight;
      }
    }
  }, [activeMessages, activeId]);

  const handleChatScroll = () => {
    const el = chatAreaRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom < 96;
    shouldAutoScrollRef.current = nearBottom;
    setShowScrollBottom(!nearBottom && activeMessages.length > 0);
  };

  const stopStreaming = useCallback(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    if (streamingMessageId && activeId) {
      setConversations((prev) =>
        prev.map((conv) =>
          conv.id === activeId
            ? {
                ...conv,
                messages: conv.messages.map((msg) =>
                  msg.id === streamingMessageId && msg.imagePending
                    ? {...msg, imagePending: undefined, error: 'Image generation canceled.'}
                    : msg,
                ),
              }
            : conv,
        ),
      );
    }
    setIsStreaming(false);
    setStreamingMessageId(null);
  }, [activeId, streamingMessageId]);

  const handleNewChat = useCallback(() => {
    stopStreaming();
    setActiveId(null);
    setInput('');
    setAttachment(null);
    setAttachmentHint(undefined);
    setShowScrollBottom(false);
  }, [stopStreaming]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.key.toLowerCase() === 'o') {
        event.preventDefault();
        handleNewChat();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleNewChat]);

  const runImageGeneration = useCallback(
    async (
      convId: string,
      assistantMessageId: string,
      request: {
        prompt: string;
        style: ImageStyle;
        aspectRatio: ImageAspectRatio;
        sourceImage?: ChatAttachment;
      },
    ) => {
      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      setIsStreaming(true);
      setStreamingMessageId(assistantMessageId);
      shouldAutoScrollRef.current = true;

      const result = await generateOrEditImage(
        {
          prompt: request.prompt,
          style: request.style,
          aspectRatio: request.aspectRatio,
          image: request.sourceImage
            ? {
                mimeType: request.sourceImage.mimeType,
                data: request.sourceImage.data,
              }
            : undefined,
        },
        controller.signal,
      );

      if (result.error === 'ABORTED') {
        return;
      }

      setConversations((prev) =>
        prev.map((conv) => {
          if (conv.id !== convId) return conv;
          return {
            ...conv,
            updatedAt: Date.now(),
            messages: conv.messages.map((msg) => {
              if (msg.id !== assistantMessageId) return msg;
              if (result.error || !result.image) {
                return {
                  ...msg,
                  imagePending: undefined,
                  error:
                    result.error ||
                    'Could not generate an image for that prompt. Please try again.',
                };
              }
              return {
                ...msg,
                imagePending: undefined,
                text: result.text || '',
                generatedImage: {
                  mimeType: result.image.mimeType,
                  data: result.image.data,
                  style: request.style,
                  aspectRatio: request.aspectRatio,
                  prompt: request.prompt,
                  isEdit: Boolean(request.sourceImage),
                },
                imageRequest: request,
              };
            }),
          };
        }),
      );

      setIsStreaming(false);
      setStreamingMessageId(null);
      abortControllerRef.current = null;
    },
    [],
  );

  const runAssistantStream = useCallback(
    async (
      convId: string,
      historyForApi: ChatMessage[],
      assistantMessageId: string,
      urlsForTurn?: string[],
      userAttachment?: ChatAttachment | null,
    ) => {
      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      setIsStreaming(true);
      setStreamingMessageId(assistantMessageId);
      shouldAutoScrollRef.current = true;

      let accumulated = '';
      let rafId: number | null = null;

      const flushDelta = () => {
        rafId = null;
        const snapshot = accumulated;
        setConversations((prev) =>
          prev.map((conv) => {
            if (conv.id !== convId) return conv;
            return {
              ...conv,
              updatedAt: Date.now(),
              messages: conv.messages.map((msg) =>
                msg.id === assistantMessageId
                  ? {...msg, text: snapshot, statusLabel: undefined, error: undefined}
                  : msg,
              ),
            };
          }),
        );
      };

      const cancelPendingRaf = () => {
        if (rafId !== null) {
          window.cancelAnimationFrame(rafId);
          rafId = null;
        }
      };

      const findFallbackSourceImage = (): ChatAttachment | undefined => {
        if (userAttachment) return userAttachment;
        for (let i = historyForApi.length - 1; i >= 0; i -= 1) {
          const m = historyForApi[i];
          if (m.generatedImage) {
            return {
              name: 'previous-image.png',
              mimeType: m.generatedImage.mimeType,
              data: m.generatedImage.data,
            };
          }
          if (m.attachment?.mimeType.startsWith('image/')) return m.attachment;
        }
        return undefined;
      };

      await streamChatReply(
        historyForApi,
        {
          urls: urlsForTurn,
        },
        {
          onStatus(label) {
            setConversations((prev) =>
              prev.map((conv) => {
                if (conv.id !== convId) return conv;
                return {
                  ...conv,
                  messages: conv.messages.map((msg) =>
                    msg.id === assistantMessageId
                      ? {...msg, statusLabel: label}
                      : msg,
                  ),
                };
              }),
            );
          },
          onImagePending(meta) {
            const sourceImage = meta.isEdit ? findFallbackSourceImage() : undefined;
            setConversations((prev) =>
              prev.map((conv) => {
                if (conv.id !== convId) return conv;
                return {
                  ...conv,
                  updatedAt: Date.now(),
                  messages: conv.messages.map((msg) =>
                    msg.id === assistantMessageId
                      ? {
                          ...msg,
                          statusLabel: undefined,
                          error: undefined,
                          imagePending: {
                            style: meta.style,
                            aspectRatio: meta.aspectRatio,
                            isEdit: meta.isEdit,
                          },
                          imageRequest: {
                            prompt: meta.prompt,
                            style: meta.style,
                            aspectRatio: meta.aspectRatio,
                            sourceImage,
                          },
                        }
                      : msg,
                  ),
                };
              }),
            );
          },
          onImage(image, caption) {
            cancelPendingRaf();
            const sourceImage = image.isEdit ? findFallbackSourceImage() : undefined;
            setConversations((prev) =>
              prev.map((conv) => {
                if (conv.id !== convId) return conv;
                return {
                  ...conv,
                  updatedAt: Date.now(),
                  messages: conv.messages.map((msg) =>
                    msg.id === assistantMessageId
                      ? {
                          ...msg,
                          imagePending: undefined,
                          statusLabel: undefined,
                          error: undefined,
                          text: caption || '',
                          generatedImage: image,
                          imageRequest: {
                            prompt: image.prompt,
                            style: image.style,
                            aspectRatio: image.aspectRatio,
                            sourceImage,
                          },
                        }
                      : msg,
                  ),
                };
              }),
            );
          },
          onDelta(chunk) {
            accumulated += chunk;
            if (rafId === null) {
              rafId = window.requestAnimationFrame(flushDelta);
            }
          },
          onGrounding(grounding) {
            setConversations((prev) =>
              prev.map((conv) => {
                if (conv.id !== convId) return conv;
                return {
                  ...conv,
                  updatedAt: Date.now(),
                  messages: conv.messages.map((msg) =>
                    msg.id === assistantMessageId
                      ? {...msg, grounding}
                      : msg,
                  ),
                };
              }),
            );
          },
          onDone() {
            cancelPendingRaf();
            const finalText = accumulated;
            setConversations((prev) =>
              prev.map((conv) => {
                if (conv.id !== convId) return conv;
                return {
                  ...conv,
                  updatedAt: Date.now(),
                  messages: conv.messages.map((msg) =>
                    msg.id === assistantMessageId
                      ? msg.generatedImage
                        ? {...msg, imagePending: undefined, statusLabel: undefined}
                        : {...msg, text: finalText, imagePending: undefined, statusLabel: undefined}
                      : msg,
                  ),
                };
              }),
            );
            setIsStreaming(false);
            setStreamingMessageId(null);
            abortControllerRef.current = null;
          },
          onError(message) {
            cancelPendingRaf();
            const finalText = accumulated;
            setConversations((prev) =>
              prev.map((conv) => {
                if (conv.id !== convId) return conv;
                return {
                  ...conv,
                  updatedAt: Date.now(),
                  messages: conv.messages.map((msg) =>
                    msg.id === assistantMessageId
                      ? {
                          ...msg,
                          text: finalText,
                          imagePending: undefined,
                          error: message,
                          statusLabel: undefined,
                        }
                      : msg,
                  ),
                };
              }),
            );
            setIsStreaming(false);
            setStreamingMessageId(null);
            abortControllerRef.current = null;
          },
        },
        controller.signal,
      );
    },
    [],
  );

  const sendMessage = useCallback(
    async (overridePrompt?: string) => {
      const text = (overridePrompt ?? input).trim();
      const currentAttachment = overridePrompt ? null : attachment;
      const detectedUrls = extractPreviewUrls(text);
      if ((!text && !currentAttachment) || isStreaming) return;

      const now = Date.now();
      const userMessage: ChatMessage = {
        id: createId(),
        role: 'user',
        text,
        createdAt: now,
        attachment: currentAttachment ?? undefined,
        urls: detectedUrls.length > 0 ? detectedUrls : undefined,
      };
      const assistantMessage: ChatMessage = {
        id: createId(),
        role: 'assistant',
        text: '',
        createdAt: now,
      };

      let targetConvId = activeId;
      let isFirstTurn = false;
      let historyForApi: ChatMessage[] = [];

      if (!targetConvId || !conversations.some((c) => c.id === targetConvId)) {
        targetConvId = createId();
        isFirstTurn = true;
        const newConv: Conversation = {
          id: targetConvId,
          title: fallbackTitle(text, currentAttachment, detectedUrls),
          messages: [userMessage, assistantMessage],
          createdAt: now,
          updatedAt: now,
          titleGenerated: false,
        };
        historyForApi = [userMessage];
        setConversations((prev) => [newConv, ...prev]);
        setActiveId(targetConvId);
      } else {
        const existing = conversations.find((c) => c.id === targetConvId)!;
        isFirstTurn = existing.messages.length === 0;
        historyForApi = [...existing.messages, userMessage];
        setConversations((prev) =>
          prev.map((conv) =>
            conv.id === targetConvId
              ? {
                  ...conv,
                  updatedAt: now,
                  messages: [...conv.messages, userMessage, assistantMessage],
                }
              : conv,
          ),
        );
      }

      if (!overridePrompt) {
        setInput('');
        setAttachment(null);
        setAttachmentHint(undefined);
      }

      const convIdForTitle = targetConvId;
      if (isFirstTurn && text) {
        void generateConversationTitle(text).then((generated) => {
          if (!generated) return;
          setConversations((prev) =>
            prev.map((conv) =>
              conv.id === convIdForTitle && !conv.titleGenerated
                ? {...conv, title: generated, titleGenerated: true}
                : conv,
            ),
          );
        });
      }

      await runAssistantStream(
        targetConvId,
        historyForApi,
        assistantMessage.id,
        detectedUrls.length > 0 ? detectedUrls : undefined,
        currentAttachment,
      );
    },
    [activeId, attachment, conversations, input, isStreaming, runAssistantStream],
  );

  const handleRegenerateMessage = useCallback(
    async (targetMessageId: string) => {
      if (!activeConversation || isStreaming) return;
      const msgs = activeConversation.messages;
      const idx = msgs.findIndex((m) => m.id === targetMessageId);
      if (idx === -1) return;

      const targetMsg = msgs[idx];
      if (targetMsg.imageRequest) {
        const req = targetMsg.imageRequest;
        setConversations((prev) =>
          prev.map((conv) =>
            conv.id === activeConversation.id
              ? {
                  ...conv,
                  updatedAt: Date.now(),
                  messages: conv.messages.map((m) =>
                    m.id === targetMessageId
                      ? {
                          ...m,
                          error: undefined,
                          generatedImage: undefined,
                          text: '',
                          imagePending: {
                            style: req.style,
                            aspectRatio: req.aspectRatio,
                            isEdit: Boolean(req.sourceImage),
                          },
                        }
                      : m,
                  ),
                }
              : conv,
          ),
        );
        await runImageGeneration(activeConversation.id, targetMessageId, req);
        return;
      }

      const lastUserIndex = [...msgs]
        .slice(0, idx)
        .map((m, i) => ({role: m.role, i}))
        .reverse()
        .find((entry) => entry.role === 'user')?.i;

      if (lastUserIndex === undefined) return;

      const historyUpToUser = msgs.slice(0, lastUserIndex + 1);
      const lastUserMessage = msgs[lastUserIndex];
      const assistantMessage: ChatMessage = {
        id: createId(),
        role: 'assistant',
        text: '',
        createdAt: Date.now(),
      };

      setConversations((prev) =>
        prev.map((conv) =>
          conv.id === activeConversation.id
            ? {
                ...conv,
                updatedAt: Date.now(),
                messages: [...historyUpToUser, assistantMessage],
              }
            : conv,
        ),
      );

      await runAssistantStream(
        activeConversation.id,
        historyUpToUser,
        assistantMessage.id,
        lastUserMessage.urls,
        lastUserMessage.attachment,
      );
    },
    [activeConversation, isStreaming, runAssistantStream, runImageGeneration],
  );

  const handleEditGeneratedImage = useCallback((image: GeneratedImageData) => {
    setAttachment({
      name: 'generated-image.png',
      mimeType: image.mimeType,
      data: image.data,
    });
    setAttachmentHint('Describe the changes to apply');
    setFocusTrigger((prev) => prev + 1);
  }, []);

  const handleSelectConversation = (id: string) => {
    if (id === activeId) return;
    stopStreaming();
    setActiveId(id);
    shouldAutoScrollRef.current = true;
    setShowScrollBottom(false);
  };

  const handleDeleteConversation = (id: string) => {
    if (id === activeId) {
      stopStreaming();
      setActiveId(null);
    }
    setConversations((prev) => prev.filter((conv) => conv.id !== id));
  };

  const handleRenameConversation = (id: string, title: string) => {
    setConversations((prev) =>
      prev.map((conv) =>
        conv.id === id ? {...conv, title, titleGenerated: true} : conv,
      ),
    );
  };

  const handleClearAll = () => {
    stopStreaming();
    setConversations([]);
    setActiveId(null);
    setInput('');
    setAttachment(null);
    setAttachmentHint(undefined);
  };

  const lastAssistantId = [...activeMessages]
    .reverse()
    .find((m) => m.role === 'assistant')?.id;

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-[#f8f7fc] text-[#211b31] dark:bg-[#050505] dark:text-[#f5f3ff]">
      <Sidebar
        conversations={conversations}
        activeId={activeId}
        onSelect={handleSelectConversation}
        onNewChat={handleNewChat}
        onDelete={handleDeleteConversation}
        onRename={handleRenameConversation}
        onOpenSettings={() => setSettingsOpen(true)}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <main className="kairo-ambient-bg flex min-w-0 flex-1 flex-col">
        <header className="flex h-[68px] shrink-0 items-center justify-between gap-4 border-b border-[#e8e1f2] bg-white/90 px-4 backdrop-blur-xl sm:px-6 dark:border-white/8 dark:bg-[#050505]/80">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl text-[#302641] transition-colors hover:bg-[#f2ecfb] md:hidden dark:text-[#d4d4e8] dark:hover:bg-white/10"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>

            {sidebarCollapsed ? (
              <button
                type="button"
                onClick={() => setSidebarCollapsed(false)}
                className="hidden h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl text-[#6e6480] transition-colors hover:bg-[#f2ecfb] md:flex dark:text-[#a1a1b5] dark:hover:bg-white/10 dark:hover:text-white"
                aria-label="Expand sidebar"
                title="Expand sidebar"
              >
                <PanelLeftOpen className="h-[18px] w-[18px]" />
              </button>
            ) : null}

            <div className="flex min-w-0 items-center gap-2.5">
              {(sidebarCollapsed || !activeConversation) ? (
                <KairoLogo size={28} glow="sm" blend className="hidden sm:block" />
              ) : null}
              <h3 className="truncate font-display text-[18px] font-bold tracking-tight text-[#141022] whitespace-nowrap dark:text-white">
                {activeConversation?.title || 'Kairo AI'}
              </h3>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            {activeMessages.length > 0 ? (
              <button
                type="button"
                onClick={handleNewChat}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-[#e8e1f2] bg-[#f8f7fc] px-3 text-xs font-medium text-[#302641] transition-colors hover:border-[#7800FF] hover:text-[#7800FF] md:hidden whitespace-nowrap dark:border-[#A855F7]/30 dark:bg-[#12121f] dark:text-white"
                aria-label="New chat"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>New</span>
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-[#A855F7]/30 bg-[#0B0B12] p-0.5 shadow-[0_0_16px_rgba(120,0,255,0.28)] transition-all hover:border-[#A855F7]/65 hover:shadow-[0_0_22px_rgba(168,85,247,0.45)]"
              aria-label="Open Kairo AI settings"
              title="Settings"
            >
              <KairoLogo size={32} blend thinking={isStreaming} alt="Kairo AI" />
            </button>
          </div>
        </header>

        <div className="relative flex min-h-0 flex-1 flex-col">
          <div
            ref={chatAreaRef}
            onScroll={handleChatScroll}
            className="kairo-scroll-main flex flex-1 flex-col overflow-y-auto px-3 py-5 sm:px-6 sm:py-7"
          >
            {activeMessages.length === 0 ? (
              <WelcomeView onSelectSuggestion={(prompt) => void sendMessage(prompt)} />
            ) : (
              <div className="mx-auto flex w-full max-w-[780px] flex-col gap-5 pb-4">
                {activeMessages.map((msg) => (
                  <MessageItem
                    key={msg.id}
                    message={msg}
                    isStreaming={isStreaming && msg.id === streamingMessageId}
                    isLastAssistant={msg.id === lastAssistantId}
                    onRetry={
                      msg.error && !isStreaming
                        ? () => void handleRegenerateMessage(msg.id)
                        : undefined
                    }
                    onRegenerate={
                      !isStreaming && (msg.id === lastAssistantId || Boolean(msg.generatedImage))
                        ? () => void handleRegenerateMessage(msg.id)
                        : undefined
                    }
                    onEditGeneratedImage={
                      msg.generatedImage ? handleEditGeneratedImage : undefined
                    }
                    onPreviewImage={msg.generatedImage ? setPreviewImage : undefined}
                  />
                ))}
              </div>
            )}
          </div>

          {showScrollBottom ? (
            <button
              type="button"
              onClick={() => scrollToBottom('smooth')}
              className="absolute right-6 bottom-4 flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-[#ded4ed] bg-white/90 text-[#52466b] backdrop-blur-md transition-all hover:-translate-y-0.5 hover:border-[#7800FF] hover:text-[#7800FF] dark:border-[#A855F7]/35 dark:bg-[#0f0f1a]/90 dark:text-[#d4d4e8] dark:shadow-[0_0_16px_rgba(120,0,255,0.22)] dark:hover:border-[#A855F7] dark:hover:text-white"
              aria-label="Scroll to latest message"
            >
              <ArrowDown className="h-4 w-4" />
            </button>
          ) : null}
        </div>

        <Composer
          value={input}
          onChange={setInput}
          attachment={attachment}
          onAttachmentChange={(next) => {
            setAttachment(next);
            if (!next) setAttachmentHint(undefined);
          }}
          attachmentHint={attachmentHint}
          focusTrigger={focusTrigger}
          onSend={() => void sendMessage()}
          onStop={stopStreaming}
          isStreaming={isStreaming}
        />
      </main>

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
        hasSavedChats={hasSavedChats}
        onClearAll={handleClearAll}
      />

      {previewImage ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-8"
          role="dialog"
          aria-modal="true"
          aria-label="Generated image preview"
        >
          <div
            className="fixed inset-0 bg-black/90 backdrop-blur-md"
            onClick={() => setPreviewImage(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 flex max-h-full max-w-5xl flex-col items-center gap-4">
            <img
              src={`data:${previewImage.mimeType};base64,${previewImage.data}`}
              alt={previewImage.prompt}
              referrerPolicy="no-referrer"
              className="max-h-[80vh] w-auto max-w-full rounded-2xl border border-[#A855F7]/30 object-contain shadow-[0_0_60px_rgba(120,0,255,0.28)]"
            />
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => downloadImage(previewImage)}
                className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-gradient-to-r from-[#7800FF] to-[#A855F7] px-4 py-2 text-sm font-semibold text-white shadow-[0_0_20px_rgba(120,0,255,0.4)] hover:brightness-110"
              >
                <Download className="h-4 w-4" />
                <span>Download</span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewImage(null)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-4 py-2 text-sm font-medium text-white hover:bg-white/15"
              >
                <X className="h-4 w-4" />
                <span>Close</span>
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
