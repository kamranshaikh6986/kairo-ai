import {
  Code2,
  Lightbulb,
  MessageCircle,
  Sparkles,
} from 'lucide-react';
import {KairoLogo} from './KairoLogo';

interface Suggestion {
  id: string;
  title: string;
  subtitle: string;
  prompt: string;
  icon: typeof Lightbulb;
}

const SUGGESTIONS: Suggestion[] = [
  {
    id: 'explain-ai',
    title: 'Explain AI',
    subtitle: 'Understand core concepts clearly',
    prompt: 'Explain artificial intelligence in simple terms with everyday examples.',
    icon: Lightbulb,
  },
  {
    id: 'write-code',
    title: 'Write Code',
    subtitle: 'Build, debug, and optimize',
    prompt: 'Write a clean Python program for a command-line to-do list manager and explain how it works.',
    icon: Code2,
  },
  {
    id: 'generate-ideas',
    title: 'Generate Ideas',
    subtitle: 'Brainstorm fresh concepts',
    prompt: 'Give me 5 creative weekend project ideas that combine design and technology.',
    icon: Sparkles,
  },
  {
    id: 'ask-anything',
    title: 'Ask Anything',
    subtitle: 'Search, browse, or create images',
    prompt: 'Give me practical, science-backed study tips to learn complex topics faster.',
    icon: MessageCircle,
  },
];

interface WelcomeViewProps {
  onSelectSuggestion: (prompt: string) => void;
}

export function WelcomeView({onSelectSuggestion}: WelcomeViewProps) {
  return (
    <div className="kairo-fade-up mx-auto flex w-full max-w-[700px] flex-1 flex-col items-center justify-center px-2 py-8 sm:py-12">
      <div className="mb-10 text-center">
        <div className="relative mx-auto mb-4 flex h-[132px] w-[132px] items-center justify-center sm:h-[156px] sm:w-[156px]">
          <div
            aria-hidden="true"
            className="kairo-aura-pulse pointer-events-none absolute inset-2 rounded-full bg-radial from-[#7800FF]/45 via-[#A855F7]/18 to-transparent blur-2xl"
          />
          <KairoLogo
            size={148}
            glow="lg"
            blend
            className="relative z-10 h-full w-full"
            alt="Kairo AI 3D purple K logo"
          />
        </div>

        <h1 className="font-display text-[30px] font-bold tracking-tight text-[#141022] sm:text-[42px] [text-wrap:balance] dark:text-white">
          Hello, I&apos;m{' '}
          <span className="bg-gradient-to-r from-[#7800FF] via-[#A855F7] to-[#d8b4fe] bg-clip-text text-transparent">
            Kairo AI
          </span>
        </h1>
        <p className="mt-3 text-[15px] text-[#665c78] sm:text-base dark:text-[#a1a1b5]">
          Your intelligent AI assistant. How can I help you today?
        </p>
      </div>

      <div className="grid w-full grid-cols-1 gap-3.5 sm:grid-cols-2 sm:gap-4">
        {SUGGESTIONS.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectSuggestion(item.prompt)}
              className="group flex cursor-pointer items-start gap-3.5 rounded-2xl border border-[#e8e1f2] bg-white/90 p-4.5 text-left backdrop-blur-xl transition-all duration-200 ease-out hover:-translate-y-0.5 hover:border-[#7800FF]/60 hover:shadow-[0_0_24px_rgba(120,0,255,0.16)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A855F7]/60 dark:border-white/10 dark:bg-[#0f0f19]/80 dark:hover:border-[#A855F7]/55 dark:hover:bg-[#141126] dark:hover:shadow-[0_0_28px_rgba(120,0,255,0.22)]"
            >
              <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#7800FF]/15 bg-[#7800FF]/10 text-[#7800FF] transition-all duration-200 group-hover:border-[#A855F7]/40 group-hover:bg-gradient-to-br group-hover:from-[#7800FF] group-hover:to-[#A855F7] group-hover:text-white group-hover:shadow-[0_0_16px_rgba(168,85,247,0.45)] dark:border-[#A855F7]/25 dark:bg-[#7800FF]/16 dark:text-[#c084fc]">
                <Icon className="h-[18px] w-[18px]" strokeWidth={2} />
              </span>
              <span className="min-w-0">
                <span className="block font-display text-[15px] font-semibold text-[#141022] dark:text-white">
                  {item.title}
                </span>
                <span className="mt-0.5 block text-[13px] text-[#6d6380] dark:text-[#9898b0]">
                  {item.subtitle}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
