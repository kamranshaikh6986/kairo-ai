import {useMemo, useState} from 'react';
import {
  Check,
  MessageSquare,
  PanelLeftClose,
  Pencil,
  Plus,
  Search,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import type {Conversation} from '../types/chat';
import {KairoLogo} from './KairoLogo';

interface SidebarProps {
  conversations: Conversation[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onNewChat: () => void;
  onDelete: (id: string) => void;
  onRename: (id: string, title: string) => void;
  onOpenSettings: () => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

function getDateBucket(timestamp: number): string {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const oneDay = 24 * 60 * 60 * 1000;

  if (timestamp >= startOfToday) return 'Today';
  if (timestamp >= startOfToday - oneDay) return 'Yesterday';
  if (timestamp >= startOfToday - 7 * oneDay) return 'Previous 7 days';
  return 'Older';
}

export function Sidebar({
  conversations,
  activeId,
  onSelect,
  onNewChat,
  onDelete,
  onRename,
  onOpenSettings,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const [search, setSearch] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');

  const grouped = useMemo(() => {
    const query = search.trim().toLowerCase();
    const sorted = [...conversations]
      .filter((conv) => conv.messages.length > 0)
      .filter((conv) => {
        if (!query) return true;
        if (conv.title.toLowerCase().includes(query)) return true;
        return conv.messages.some((m) => m.text.toLowerCase().includes(query));
      })
      .sort((a, b) => b.updatedAt - a.updatedAt);

    const bucketOrder = ['Today', 'Yesterday', 'Previous 7 days', 'Older'];
    const map = new Map<string, Conversation[]>();
    for (const conv of sorted) {
      const bucket = getDateBucket(conv.updatedAt);
      const list = map.get(bucket) ?? [];
      list.push(conv);
      map.set(bucket, list);
    }

    return bucketOrder
      .filter((bucket) => (map.get(bucket)?.length ?? 0) > 0)
      .map((bucket) => ({label: bucket, items: map.get(bucket) ?? []}));
  }, [conversations, search]);

  const hasSavedChats = conversations.some((conv) => conv.messages.length > 0);

  const startRename = (conv: Conversation) => {
    setEditingId(conv.id);
    setDraftTitle(conv.title);
  };

  const commitRename = () => {
    if (editingId && draftTitle.trim()) {
      onRename(editingId, draftTitle.trim());
    }
    setEditingId(null);
    setDraftTitle('');
  };

  const panel = (
    <aside className="flex h-full w-[272px] shrink-0 flex-col border-r border-[#a855f7]/15 bg-[#0B0B12] px-4 py-5 text-white">
      <div className="mb-6 flex items-center justify-between gap-2 px-1">
        <div className="flex min-w-0 items-center gap-3">
          <KairoLogo size={42} glow="sm" blend />
          <div className="min-w-0 font-display text-[22px] font-bold tracking-tight leading-none text-white whitespace-nowrap">
            Kairo <span className="bg-gradient-to-r from-[#A855F7] to-[#d8b4fe] bg-clip-text text-transparent">AI</span>
          </div>
        </div>

        <button
          type="button"
          onClick={onToggleCollapse}
          className="hidden h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[#8c8ca3] transition-colors hover:bg-white/8 hover:text-white md:flex"
          aria-label="Collapse sidebar"
          title="Collapse sidebar"
        >
          <PanelLeftClose className="h-[18px] w-[18px]" />
        </button>

        <button
          type="button"
          onClick={onCloseMobile}
          className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[#a1a1b5] transition-colors hover:bg-white/10 hover:text-white md:hidden"
          aria-label="Close sidebar"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <button
        type="button"
        onClick={() => {
          onNewChat();
          onCloseMobile();
        }}
        className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#7800FF] to-[#A855F7] px-4 py-3 text-[15px] font-semibold text-white shadow-[0_0_24px_rgba(120,0,255,0.38)] transition-all duration-150 hover:shadow-[0_0_32px_rgba(168,85,247,0.58)] hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A855F7] whitespace-nowrap"
      >
        <Plus className="h-[18px] w-[18px]" strokeWidth={2.4} />
        <span>New Chat</span>
      </button>

      {hasSavedChats ? (
        <div className="relative mt-4">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#73738c]" />
          <input
            type="text"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search chats..."
            className="w-full rounded-xl border border-white/10 bg-[#12121d] py-2 pr-8 pl-9 text-sm text-[#f0eef9] placeholder:text-[#73738c] transition-colors focus:border-[#A855F7]/60 focus:outline-none focus:ring-1 focus:ring-[#7800FF]/40"
            aria-label="Search recent chats"
          />
          {search ? (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer text-[#73738c] hover:text-white"
              aria-label="Clear search"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="mt-6 flex min-h-0 flex-1 flex-col">
        <h4 className="mb-2.5 px-2 text-xs font-semibold tracking-wide text-[#8888a0]">
          Recent Chats
        </h4>

        <div className="kairo-scroll-dark flex-1 space-y-4 overflow-y-auto pr-1">
          {!hasSavedChats ? (
            <div className="px-2 py-3 text-sm text-[#6f6f87]">
              No conversations yet
            </div>
          ) : grouped.length === 0 ? (
            <div className="px-2 py-3 text-sm text-[#6f6f87]">
              No matching chats
            </div>
          ) : (
            grouped.map((group) => (
              <div key={group.label}>
                <div className="mb-1 px-2 text-[11px] font-medium text-[#66667f]">
                  {group.label}
                </div>
                <div className="space-y-0.5">
                  {group.items.map((conv) => {
                    const isActive = conv.id === activeId;
                    const isEditing = editingId === conv.id;

                    if (isEditing) {
                      return (
                        <div
                          key={conv.id}
                          className="flex items-center gap-1 rounded-xl border border-[#A855F7]/40 bg-[#171329] px-2 py-1.5"
                        >
                          <input
                            type="text"
                            autoFocus
                            value={draftTitle}
                            onChange={(e) => setDraftTitle(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') commitRename();
                              if (e.key === 'Escape') {
                                setEditingId(null);
                                setDraftTitle('');
                              }
                            }}
                            onBlur={commitRename}
                            className="min-w-0 flex-1 bg-transparent text-sm text-white focus:outline-none"
                          />
                          <button
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              commitRename();
                            }}
                            className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded text-[#A855F7] hover:bg-white/10"
                            aria-label="Save title"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={conv.id}
                        className={`group flex items-center gap-2 rounded-xl border px-2.5 py-2 transition-all duration-150 ${
                          isActive
                            ? 'border-[#A855F7]/35 bg-[#7800FF]/18 text-white shadow-[0_0_16px_rgba(120,0,255,0.16)]'
                            : 'border-transparent text-[#c4c4d8] hover:border-white/8 hover:bg-white/5 hover:text-white'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            onSelect(conv.id);
                            onCloseMobile();
                          }}
                          className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-left text-sm"
                        >
                          <MessageSquare
                            className={`h-4 w-4 shrink-0 ${
                              isActive ? 'text-[#A855F7]' : 'text-[#6c6c85]'
                            }`}
                          />
                          <span className="truncate">{conv.title}</span>
                        </button>

                        <div
                          className={`flex shrink-0 items-center gap-0.5 transition-opacity ${
                            isActive ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => startRename(conv)}
                            className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-[#9898b0] hover:bg-white/10 hover:text-white"
                            aria-label={`Rename ${conv.title}`}
                            title="Rename"
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDelete(conv.id)}
                            className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-[#9898b0] hover:bg-red-500/20 hover:text-red-300"
                            aria-label={`Delete ${conv.title}`}
                            title="Delete"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      <div className="mt-4 border-t border-white/10 pt-3">
        <button
          type="button"
          onClick={() => {
            onOpenSettings();
            onCloseMobile();
          }}
          className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2.5 text-sm font-medium text-[#c4c4d8] transition-colors hover:bg-white/6 hover:text-white"
        >
          <Settings className="h-4 w-4 text-[#A855F7]" />
          <span>Settings</span>
        </button>
      </div>
    </aside>
  );

  return (
    <>
      {!collapsed ? (
        <div className="hidden h-full md:flex">{panel}</div>
      ) : null}

      {mobileOpen ? (
        <div className="fixed inset-0 z-50 flex md:hidden" role="dialog" aria-modal="true">
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-sm"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 flex h-full">{panel}</div>
        </div>
      ) : null}
    </>
  );
}
