import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { openExternalUrl } from '../../lib/api';
import { highlightCodeLine, parseMarkdownBlocks } from '../../lib/markdown';
import { THEMES, type ThemeTokens } from '../../lib/themes';
import { useUiStore } from '../../stores/useUiStore';

/** Opens the passage behind a reference such as [E1]; null when it is not a confirmed source. */
export type CiteLookup = (alias: string) => { label: string; open: () => void } | null;

function renderInline(text: string, theme: ThemeTokens, cite?: CiteLookup): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const regex = /(\[Source:[^\]]+\]|\[[^\]]+\]\(https?:\/\/[^\s)]+\)|\[E\d+\]|`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|(?<!\w)_[^_]+_(?!\w))/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let key = 0;

  while ((m = regex.exec(text)) !== null) {
    if (m.index > last) {
      parts.push(text.slice(last, m.index));
    }
    const token = m[0];
    if (token.startsWith('[Source:')) {
      parts.push(
        <span
          key={key++}
          className={`inline-flex items-center px-1.5 py-0.5 mx-0.5 rounded text-[11px] font-medium border ${theme.accentSoft}`}
        >
          {token.slice(1, -1)}
        </span>,
      );
    } else if (/^\[E\d+\]$/.test(token)) {
      const alias = token.slice(1, -1);
      const source = cite?.(alias);
      parts.push(
        source ? (
          <button
            key={key++}
            type="button"
            onClick={source.open}
            title={source.label}
            aria-label={`Source ${alias.slice(1)}: ${source.label}`}
            className={`mx-0.5 px-1 rounded border-b-2 text-[11.5px] font-medium align-baseline ${theme.marker}`}
          >
            {alias.slice(1)}
          </button>
        ) : (
          token
        ),
      );
    } else if (token.startsWith('[')) {
      const split = token.lastIndexOf('](');
      const href = token.slice(split + 2, -1);
      parts.push(
        <a
          key={key++}
          href={href}
          title={href}
          onClick={(e) => {
            e.preventDefault();
            void openExternalUrl(href);
          }}
          className={`underline underline-offset-2 ${theme.accentText}`}
        >
          {token.slice(1, split)}
        </a>,
      );
    } else if (token.startsWith('`')) {
      parts.push(
        <code
          key={key++}
          className={`px-1.5 py-0.5 rounded font-mono text-[12px] ${
            theme.isDark
              ? 'bg-white/10'
              : 'bg-black/[0.06]'
          }`}
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith('**')) {
      parts.push(
        <strong key={key++} className="font-semibold">
          {token.slice(2, -2)}
        </strong>,
      );
    } else {
      parts.push(
        <em key={key++} className="italic">
          {token.slice(1, -1)}
        </em>,
      );
    }
    last = m.index + token.length;
  }

  if (last < text.length) {
    parts.push(text.slice(last));
  }
  return parts;
}

function CodeBlock({ lang, content }: { lang: string; content: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures in restricted environments
    }
  };

  const lines = content.split('\n');

  return (
    <div className="my-3 rounded-lg overflow-hidden border border-white/10 bg-[#141617] text-zinc-100">
      <div className="flex items-center justify-between px-3 py-1.5 text-[11px] border-b border-white/10">
        <span className="text-zinc-400">{lang || 'code'}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded hover:bg-zinc-800 text-zinc-300 transition-colors"
          aria-label="Copy code"
        >
          {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className="p-3 overflow-x-auto text-[12.5px] leading-relaxed font-mono">
        <code>
          {lines.map((line, li) => (
            <div key={li}>
              {highlightCodeLine(line).map((tok, ti) => {
                const cls =
                  tok.kind === 'keyword'
                    ? 'text-violet-400 font-medium'
                    : tok.kind === 'string'
                    ? 'text-emerald-300'
                    : tok.kind === 'comment'
                    ? 'text-zinc-400 italic'
                    : tok.kind === 'number'
                    ? 'text-amber-300'
                    : 'text-zinc-100';
                return (
                  <span key={ti} className={cls}>
                    {tok.text}
                  </span>
                );
              })}
              {line.length === 0 ? '\u00A0' : null}
            </div>
          ))}
        </code>
      </pre>
    </div>
  );
}

export const Markdown: React.FC<{ content: string; cite?: CiteLookup }> = React.memo(({ content, cite }) => {
  const theme = useUiStore((s) => THEMES[s.theme]);
  const blocks = parseMarkdownBlocks(content);
  if (blocks.length === 0) {
    return <span className="whitespace-pre-wrap">{content}</span>;
  }

  return (
    <div className="space-y-2.5 text-[14px] leading-[1.7] break-words">
      {blocks.map((block, idx) => {
        switch (block.type) {
          case 'code':
            return <CodeBlock key={idx} lang={block.lang} content={block.content} />;
          case 'heading': {
            const cls =
              block.level === 1
                ? 'text-[17px] font-semibold tracking-tight mt-4'
                : block.level === 2
                ? 'text-[15.5px] font-semibold tracking-tight mt-3'
                : 'text-[14px] font-semibold mt-2.5';
            return (
              <div key={idx} className={cls}>
                {renderInline(block.text, theme, cite)}
              </div>
            );
          }
          case 'blockquote':
            return (
              <blockquote
                key={idx}
                className={`ds-passage border-l-2 pl-3 py-1 space-y-1 ${theme.marker}`}
              >
                {block.lines.map((l, i) => (
                  <p key={i}>{renderInline(l, theme, cite)}</p>
                ))}
              </blockquote>
            );
          case 'ul':
            return (
              <ul key={idx} className="list-disc pl-5 space-y-1">
                {block.items.map((item, i) => (
                  <li key={i}>{renderInline(item, theme, cite)}</li>
                ))}
              </ul>
            );
          case 'ol':
            return (
              <ol key={idx} className="list-decimal pl-5 space-y-1">
                {block.items.map((item, i) => (
                  <li key={i}>{renderInline(item, theme, cite)}</li>
                ))}
              </ol>
            );
          case 'table':
            return (
              <div key={idx} className={`overflow-x-auto rounded-lg border ${theme.border}`}>
                <table className="w-full border-collapse text-[13px] text-left">
                  <thead className={theme.subtleBg}>
                    <tr>
                      {block.header.map((cell, i) => (
                        <th key={i} className="px-3 py-2 font-semibold align-bottom">
                          {renderInline(cell, theme, cite)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {block.rows.map((row, r) => (
                      <tr key={r} className={`border-t ${theme.border}`}>
                        {row.map((cell, i) => (
                          <td key={i} className="px-3 py-2 align-top">
                            {renderInline(cell, theme, cite)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          case 'hr':
            return <hr key={idx} className={`${theme.border} my-2`} />;
          case 'paragraph':
            return (
              <p key={idx} className="whitespace-pre-wrap">
                {renderInline(block.text, theme, cite)}
              </p>
            );
        }
      })}
    </div>
  );
});
