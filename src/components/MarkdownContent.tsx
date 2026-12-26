import {memo, useState} from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {Check, Copy} from 'lucide-react';

interface CodeBlockProps {
  language?: string;
  code: string;
}

function CodeBlock({language, code}: CodeBlockProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="my-3 overflow-hidden rounded-xl border border-[#A855F7]/20 bg-[#07070c] text-[#ece9f7]">
      <div className="flex items-center justify-between border-b border-white/10 bg-[#0e0e18] px-3.5 py-2 text-xs text-[#9c9cb5]">
        <span className="font-mono">{language || 'code'}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-[#d4d4e8] transition-colors hover:bg-[#7800FF]/25 hover:text-white whitespace-nowrap shrink-0"
          aria-label="Copy code"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-[#A855F7]" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <pre className="overflow-x-auto p-3.5 font-mono text-[13px] leading-relaxed">
        <code>{code}</code>
      </pre>
    </div>
  );
}

interface MarkdownContentProps {
  content: string;
  isStreaming?: boolean;
}

export const MarkdownContent = memo(function MarkdownContent({
  content,
  isStreaming = false,
}: MarkdownContentProps) {
  return (
    <div className="kairo-prose">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          pre({children}) {
            return <>{children}</>;
          },
          code({className, children, ...props}) {
            const match = /language-([\w-]+)/.exec(className || '');
            const text = String(children).replace(/\n$/, '');
            const isBlock = Boolean(match) || text.includes('\n');

            if (isBlock) {
              return <CodeBlock language={match?.[1]} code={text} />;
            }

            return (
              <code
                {...props}
                className="rounded-md border border-[#A855F7]/20 bg-[#f1ebfc] px-1.5 py-0.5 font-mono text-[0.86em] text-[#5e2ab0] dark:bg-[#7800FF]/18 dark:text-[#d8b4fe]"
              >
                {children}
              </code>
            );
          },
          a({href, children}) {
            const safeHref =
              typeof href === 'string' && /^(https?:|mailto:)/i.test(href.trim())
                ? href.trim()
                : '#';
            return (
              <a
                href={safeHref}
                target="_blank"
                rel="noopener noreferrer"
                className="underline decoration-[#A855F7]/50 underline-offset-2 hover:decoration-[#A855F7]"
              >
                {children}
              </a>
            );
          },
        }}
      >
        {content}
      </ReactMarkdown>
      {isStreaming ? <span className="kairo-cursor" aria-hidden="true" /> : null}
    </div>
  );
});
