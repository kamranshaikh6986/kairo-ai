import {useState} from 'react';
import {Globe, Moon, Sun, Trash2, X} from 'lucide-react';
import type {ThemeMode} from '../types/chat';
import {KairoLogo} from './KairoLogo';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  hasSavedChats: boolean;
  onClearAll: () => void;
}

export function SettingsModal({
  open,
  onClose,
  theme,
  onToggleTheme,
  hasSavedChats,
  onClearAll,
}: SettingsModalProps) {
  const [confirmClear, setConfirmClear] = useState(false);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Kairo AI Settings"
    >
      <div
        className="fixed inset-0 bg-black/75 backdrop-blur-sm"
        onClick={() => {
          setConfirmClear(false);
          onClose();
        }}
        aria-hidden="true"
      />

      <div className="kairo-msg-enter relative z-10 w-full max-w-[440px] rounded-2xl border border-[#a855f7]/30 bg-white/95 p-6 shadow-[0_0_50px_rgba(120,0,255,0.22)] backdrop-blur-xl dark:bg-[#0d0d17]/95">
        <div className="mb-5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <KairoLogo size={32} glow="sm" />
            <div>
              <h2 className="font-display text-lg font-bold text-[#141022] dark:text-white">
                Settings
              </h2>
              <p className="text-xs text-[#6f6880] dark:text-[#9898b0]">
                Customize your Kairo AI workspace
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setConfirmClear(false);
              onClose();
            }}
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-[#756c85] transition-colors hover:bg-[#f2ecfb] hover:text-[#141022] dark:text-[#9898b0] dark:hover:bg-white/10 dark:hover:text-white"
            aria-label="Close settings"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between gap-4 rounded-xl border border-[#e8e1f2] bg-[#faf9fd] px-4 py-3 dark:border-white/10 dark:bg-[#141422]">
            <div className="flex items-center gap-3">
              {theme === 'dark' ? (
                <Moon className="h-4 w-4 text-[#A855F7]" />
              ) : (
                <Sun className="h-4 w-4 text-[#7800FF]" />
              )}
              <div>
                <div className="text-sm font-medium text-[#141022] dark:text-white">
                  Appearance
                </div>
                <div className="text-xs text-[#6f6880] dark:text-[#8f8fa8]">
                  {theme === 'dark' ? 'Obsidian dark mode' : 'Light canvas mode'}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onToggleTheme}
              className="cursor-pointer rounded-lg border border-[#d8c8f5] bg-white px-3 py-1.5 text-xs font-medium text-[#5e2ab0] transition-colors hover:border-[#7800FF] dark:border-[#a855f7]/35 dark:bg-[#1d1830] dark:text-[#e9d5ff] dark:hover:border-[#A855F7]"
            >
              Switch to {theme === 'dark' ? 'Light' : 'Dark'}
            </button>
          </div>

          <div className="flex items-center gap-3 rounded-xl border border-[#e8e1f2] bg-[#faf9fd] px-4 py-3 dark:border-white/10 dark:bg-[#141422]">
            <Globe className="h-4 w-4 shrink-0 text-[#A855F7]" />
            <div>
              <div className="text-sm font-medium text-[#141022] dark:text-white">
                Automatic Web &amp; Browsing
              </div>
              <div className="text-xs text-[#6f6880] dark:text-[#8f8fa8]">
                Automatically searches for current info and reads URLs you paste
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-[#e8e1f2] bg-[#faf9fd] px-4 py-3 dark:border-white/10 dark:bg-[#141422]">
            <div className="mb-2 text-xs font-semibold text-[#5b5070] dark:text-[#b4b4cc]">
              Keyboard Shortcuts
            </div>
            <div className="space-y-1.5 text-xs text-[#6f6880] dark:text-[#9898b0]">
              <div className="flex items-center justify-between">
                <span>Send message</span>
                <kbd className="rounded border border-[#dcd3ec] bg-white px-1.5 py-0.5 font-mono text-[11px] dark:border-white/15 dark:bg-[#0b0b12] dark:text-[#e4e4f0]">
                  Enter
                </kbd>
              </div>
              <div className="flex items-center justify-between">
                <span>New line</span>
                <kbd className="rounded border border-[#dcd3ec] bg-white px-1.5 py-0.5 font-mono text-[11px] dark:border-white/15 dark:bg-[#0b0b12] dark:text-[#e4e4f0]">
                  Shift + Enter
                </kbd>
              </div>
              <div className="flex items-center justify-between">
                <span>New chat</span>
                <kbd className="rounded border border-[#dcd3ec] bg-white px-1.5 py-0.5 font-mono text-[11px] dark:border-white/15 dark:bg-[#0b0b12] dark:text-[#e4e4f0]">
                  Ctrl / Cmd + Shift + O
                </kbd>
              </div>
            </div>
          </div>

          {hasSavedChats ? (
            <div className="rounded-xl border border-red-500/20 bg-red-500/5 px-4 py-3">
              {confirmClear ? (
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-medium text-red-600 dark:text-red-300">
                    Delete all saved conversations?
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onClearAll();
                        setConfirmClear(false);
                        onClose();
                      }}
                      className="cursor-pointer rounded-lg bg-red-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-red-500"
                    >
                      Delete all
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClear(false)}
                      className="cursor-pointer rounded-lg border border-white/15 px-2.5 py-1 text-xs text-[#6f6880] hover:text-[#141022] dark:text-[#d0d0e0] dark:hover:text-white"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="flex w-full cursor-pointer items-center justify-between text-sm font-medium text-red-600 transition-colors hover:text-red-500 dark:text-red-300 dark:hover:text-red-200"
                >
                  <span>Clear chat history</span>
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
