import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import { Highlight, themes } from 'prism-react-renderer';
import { Copy, Check, FileDown } from 'lucide-react';
import { useInspectorStore } from '../../stores/inspector-store';
import { useSettingsStore } from '../../stores/settings-store';

interface CodeBlockProps {
  language: string;
  code: string;
}

const CodeBlock: React.FC<CodeBlockProps> = ({ language, code }) => {
  const [copied, setCopied] = useState(false);
  const [applying, setApplying] = useState(false);
  const [targetFile, setTargetFile] = useState('');
  const [showApplyInput, setShowApplyInput] = useState(false);
  const pushToast = useInspectorStore((s) => s.pushToast);
  const theme = useSettingsStore((s) => s.settings.theme);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleApply = async () => {
    const trimmed = targetFile.trim();
    if (!trimmed) return;
    setApplying(true);
    try {
      await window.piApi.applyCodeToFile(trimmed, code);
      pushToast(`Applied code to ${trimmed}`, 'info');
      setShowApplyInput(false);
      setTargetFile('');
    } catch (err) {
      pushToast(`Failed to apply: ${(err as Error).message}`, 'error');
    } finally {
      setApplying(false);
    }
  };

  return (
    <div className="my-2.5 rounded-lg overflow-hidden border border-border-subtle bg-[var(--code-bg)]">
      <div className="flex items-center justify-between px-3 py-1.5 bg-surface-2 border-b border-border-subtle text-[11px] text-slate-600 dark:text-slate-400">
        <span className="font-mono">{language || 'text'}</span>
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setShowApplyInput((v) => !v)}
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-surface-3 text-slate-700 dark:text-slate-300"
            title="ワークスペース内のファイルへ直接適用 (CRLF/LF 保持)"
          >
            <FileDown className="w-3 h-3" />
            Apply
          </button>
          <button
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-surface-3 text-slate-700 dark:text-slate-300"
          >
            {copied ? (
              <>
                <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                Copied
              </>
            ) : (
              <>
                <Copy className="w-3 h-3" />
                Copy
              </>
            )}
          </button>
        </div>
      </div>

      {showApplyInput && (
        <div className="flex items-center gap-2 px-3 py-1.5 bg-surface-1 border-b border-border-subtle text-xs">
          <input
            type="text"
            value={targetFile}
            onChange={(e) => setTargetFile(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleApply();
              if (e.key === 'Escape') setShowApplyInput(false);
            }}
            placeholder="適用先相対パス (例: src/index.ts)"
            className="flex-1 bg-surface-0 border border-border-subtle rounded px-2 py-0.5 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
          />
          <button
            disabled={applying || !targetFile.trim()}
            onClick={() => void handleApply()}
            className="px-2 py-0.5 rounded bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-xs"
          >
            Write
          </button>
        </div>
      )}

      <Highlight
        theme={theme === 'light' ? themes.github : themes.vsDark}
        code={code.replace(/\n$/, '')}
        language={language || 'tsx'}
      >
        {({ style, tokens, getLineProps, getTokenProps }) => (
          <pre
            style={{ ...style, background: 'transparent' }}
            className="p-3 overflow-x-auto text-xs font-mono leading-relaxed m-0"
          >
            {tokens.map((line, i) => (
              <div key={i} {...getLineProps({ line })}>
                {line.map((token, key) => (
                  <span key={key} {...getTokenProps({ token })} />
                ))}
              </div>
            ))}
          </pre>
        )}
      </Highlight>
    </div>
  );
};

interface MarkdownRendererProps {
  content: string;
}

export const MarkdownRenderer: React.FC<MarkdownRendererProps> = ({ content }) => {
  return (
    <div className="markdown-body text-sm text-slate-800 dark:text-slate-200 select-text">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeKatex]}
        components={{
          code({ className, children, ...props }) {
            const match = /language-([\w-]+)/.exec(className || '');
            const text = String(children);
            const isBlock = Boolean(match) || text.includes('\n');
            if (isBlock) {
              return <CodeBlock language={match?.[1] ?? ''} code={text} />;
            }
            return (
              <code className={className} {...props}>
                {children}
              </code>
            );
          },
          a({ href, children }) {
            return (
              <a
                href={href}
                onClick={(e) => {
                  e.preventDefault();
                  if (href) {
                    void window.piApi.openExternal(href);
                  }
                }}
                className="text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                {children}
              </a>
            );
          }
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
};
