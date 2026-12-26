import {useState} from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Globe,
  Link2,
  Lock,
  Search,
  ShieldAlert,
} from 'lucide-react';
import type {GroundingMetadata} from '../types/chat';

interface SourcesSectionProps {
  grounding: GroundingMetadata;
}

function getHostname(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, '');
  } catch {
    return rawUrl;
  }
}

function getUrlStatusMeta(status: string): {
  label: string;
  tone: string;
  Icon: typeof CheckCircle2;
} {
  const normalized = status.toLowerCase();
  if (normalized === 'success') {
    return {
      label: 'Read',
      tone: 'text-[#15803d] dark:text-[#86efac]',
      Icon: CheckCircle2,
    };
  }
  if (normalized === 'paywall') {
    return {
      label: 'Paywalled',
      tone: 'text-[#b45309] dark:text-[#fcd34d]',
      Icon: Lock,
    };
  }
  if (normalized === 'unsafe') {
    return {
      label: 'Blocked',
      tone: 'text-[#b91c1c] dark:text-[#fca5a5]',
      Icon: ShieldAlert,
    };
  }
  return {
    label: 'Unavailable',
    tone: 'text-[#b91c1c] dark:text-[#fca5a5]',
    Icon: AlertTriangle,
  };
}

function buildSuggestionsSrcDoc(html: string): string {
  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <base target="_blank" />
    <style>
      html, body {
        margin: 0;
        padding: 0;
        background: transparent;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        overflow: hidden;
      }
      .container {
        background: transparent !important;
      }
    </style>
  </head>
  <body>${html}</body>
</html>`;
}

export function SourcesSection({grounding}: SourcesSectionProps) {
  const [showAllSources, setShowAllSources] = useState(false);

  const hasSources = grounding.sources.length > 0;
  const hasUrlContexts = grounding.urlContexts.length > 0;
  const hasQueries = grounding.searchQueries.length > 0;
  const hasWidget = Boolean(grounding.searchSuggestionsHtml);

  if (!hasSources && !hasUrlContexts && !hasQueries && !hasWidget) {
    return null;
  }

  const visibleSources = showAllSources
    ? grounding.sources
    : grounding.sources.slice(0, 6);
  const hiddenCount = grounding.sources.length - visibleSources.length;

  return (
    <div className="mt-4 space-y-3 border-t border-[#e8e1f2] pt-3.5 dark:border-white/10">
      {hasUrlContexts ? (
        <div>
          <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-[#5b5070] dark:text-[#d0d0e4]">
            <Globe className="h-3.5 w-3.5 text-[#7800FF] dark:text-[#A855F7]" />
            <span>Webpages Read</span>
          </div>
          <div className="space-y-1.5">
            {grounding.urlContexts.map((item) => {
              const meta = getUrlStatusMeta(item.status);
              const StatusIcon = meta.Icon;
              return (
                <div
                  key={item.url}
                  className="flex items-center justify-between gap-3 rounded-lg border border-[#ebe5f5] bg-[#faf9fd] px-3 py-2 text-xs dark:border-white/10 dark:bg-[#141422]"
                >
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex min-w-0 flex-1 items-center gap-2 font-medium text-[#2c2340] transition-colors hover:text-[#7800FF] dark:text-[#f0eef9] dark:hover:text-[#c084fc]"
                    title={item.url}
                  >
                    <Link2 className="h-3.5 w-3.5 shrink-0 text-[#867b99]" />
                    <span className="truncate">{getHostname(item.url)}</span>
                    <span className="hidden truncate font-normal text-[#867b99] sm:inline">
                      {item.url.replace(/^https?:\/\/(www\.)?/, '')}
                    </span>
                  </a>
                  <span className={`inline-flex shrink-0 items-center gap-1 font-medium whitespace-nowrap ${meta.tone}`}>
                    <StatusIcon className="h-3.5 w-3.5" />
                    <span>{meta.label}</span>
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {hasSources ? (
        <div>
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#5b5070] dark:text-[#d0d0e4]">
              <Search className="h-3.5 w-3.5 text-[#7800FF] dark:text-[#A855F7]" />
              <span>Sources</span>
            </div>
            {grounding.sources.length > 6 ? (
              <button
                type="button"
                onClick={() => setShowAllSources((prev) => !prev)}
                className="cursor-pointer text-xs font-medium text-[#7800FF] hover:underline dark:text-[#c084fc]"
              >
                {showAllSources ? 'Show fewer' : `Show all (${grounding.sources.length})`}
              </button>
            ) : null}
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {visibleSources.map((source, index) => {
              const host = getHostname(source.url);
              const label = source.title || host;
              return (
                <a
                  key={source.url}
                  href={source.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group flex items-start justify-between gap-2 rounded-lg border border-[#ebe5f5] bg-[#faf9fd] px-3 py-2 text-left transition-colors hover:border-[#7800FF] hover:bg-[#f4effc] dark:border-white/10 dark:bg-[#141422] dark:hover:border-[#A855F7]/60 dark:hover:bg-[#1a152e]"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-medium text-[#211b31] group-hover:text-[#6728c3] dark:text-white dark:group-hover:text-[#d8b4fe]">
                      <span className="mr-1.5 font-mono text-[11px] tabular-nums text-[#8a7ea1]">
                        {index + 1}.
                      </span>
                      {label}
                    </div>
                    <div className="mt-0.5 truncate text-[11px] text-[#7a708c] dark:text-[#8f8fa8]">
                      {host}
                    </div>
                  </div>
                  <ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#968ba8] transition-colors group-hover:text-[#7800FF] dark:group-hover:text-[#c084fc]" />
                </a>
              );
            })}
          </div>

          {hiddenCount > 0 && !showAllSources ? (
            <button
              type="button"
              onClick={() => setShowAllSources(true)}
              className="mt-1.5 cursor-pointer text-[11px] font-medium text-[#7a708c] hover:text-[#7800FF] dark:text-[#8f8fa8] dark:hover:text-[#c084fc]"
            >
              +{hiddenCount} more source{hiddenCount === 1 ? '' : 's'}
            </button>
          ) : null}
        </div>
      ) : null}

      {hasWidget && grounding.searchSuggestionsHtml ? (
        <div className="overflow-hidden rounded-lg bg-[#faf9fd] px-1 py-1 dark:bg-[#f3f0fa]">
          <iframe
            title="Google Search suggestions"
            srcDoc={buildSuggestionsSrcDoc(grounding.searchSuggestionsHtml)}
            sandbox="allow-popups allow-popups-to-escape-sandbox"
            className="h-[58px] w-full border-0"
            loading="lazy"
          />
        </div>
      ) : hasQueries ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-[#6f6582] dark:text-[#9898b0]">
          <span className="inline-flex items-center gap-1 font-medium text-[#554a6a] dark:text-[#d0d0e4]">
            <Search className="h-3 w-3" />
            <span>Searched Google:</span>
          </span>
          {grounding.searchQueries.map((query, idx) => (
            <span key={query} className="inline-flex items-center gap-3">
              {idx > 0 ? <span aria-hidden="true">·</span> : null}
              <a
                href={`https://www.google.com/search?q=${encodeURIComponent(query)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="underline decoration-[#A855F7]/40 underline-offset-2 transition-colors hover:text-[#7800FF] hover:decoration-[#7800FF] dark:hover:text-[#c084fc] dark:hover:decoration-[#A855F7]"
              >
                {query}
              </a>
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}
