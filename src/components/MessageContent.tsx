import { useState } from "react";
import { Check, Copy } from "lucide-react";

interface MessageContentProps {
  text: string;
}

interface TextSegment {
  type: "text" | "code";
  content: string;
  lang?: string;
}

function splitCodeBlocks(input: string): TextSegment[] {
  const segments: TextSegment[] = [];
  const regex = /```([a-zA-Z0-9_+-]*)\n?([\s\S]*?)```/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(input)) !== null) {
    if (match.index > lastIndex) {
      segments.push({
        type: "text",
        content: input.slice(lastIndex, match.index),
      });
    }
    segments.push({
      type: "code",
      lang: match[1]?.trim() || "code",
      content: match[2].replace(/\n$/, ""),
    });
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < input.length) {
    segments.push({
      type: "text",
      content: input.slice(lastIndex),
    });
  }

  return segments;
}

function renderInline(line: string, keyPrefix: string) {
  const tokens: Array<{ type: "plain" | "bold" | "italic" | "code"; value: string }> = [];
  const pattern = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(line)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: "plain", value: line.slice(lastIndex, match.index) });
    }
    const raw = match[0];
    if (raw.startsWith("`") && raw.endsWith("`")) {
      tokens.push({ type: "code", value: raw.slice(1, -1) });
    } else if (raw.startsWith("**") && raw.endsWith("**")) {
      tokens.push({ type: "bold", value: raw.slice(2, -2) });
    } else if (raw.startsWith("*") && raw.endsWith("*")) {
      tokens.push({ type: "italic", value: raw.slice(1, -1) });
    }
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < line.length) {
    tokens.push({ type: "plain", value: line.slice(lastIndex) });
  }

  return tokens.map((token, idx) => {
    const key = `${keyPrefix}-${idx}`;
    if (token.type === "code") {
      return (
        <code
          key={key}
          className="rounded bg-slate-200/70 px-1.5 py-0.5 font-mono text-[0.85em] text-slate-900 dark:bg-slate-800 dark:text-slate-100"
        >
          {token.value}
        </code>
      );
    }
    if (token.type === "bold") {
      return (
        <strong key={key} className="font-semibold text-slate-950 dark:text-white">
          {token.value}
        </strong>
      );
    }
    if (token.type === "italic") {
      return (
        <em key={key} className="italic">
          {token.value}
        </em>
      );
    }
    return <span key={key}>{token.value}</span>;
  });
}

function CodeBlock({ lang, content }: { lang: string; content: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div className="my-3 overflow-hidden rounded-xl border border-slate-200 bg-slate-900 text-slate-100 dark:border-slate-700/80 dark:bg-[#080C12]">
      <div className="flex items-center justify-between border-b border-slate-800 px-3.5 py-2 text-xs text-slate-400">
        <span className="font-mono">{lang}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex min-h-[28px] items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-500"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-teal-400" aria-hidden="true" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <pre className="overflow-x-auto p-3.5 font-mono text-[13px] leading-relaxed">
        <code>{content}</code>
      </pre>
    </div>
  );
}

function renderProseBlock(text: string, blockKey: string) {
  const lines = text.split("\n");
  const elements: React.ReactNode[] = [];
  let listItems: { ordered: boolean; items: string[] } | null = null;

  const flushList = (keySuffix: number) => {
    if (!listItems) return;
    const ListTag = listItems.ordered ? "ol" : "ul";
    elements.push(
      <ListTag
        key={`${blockKey}-list-${keySuffix}`}
        className={`my-2.5 space-y-1.5 pl-5 ${
          listItems.ordered ? "list-decimal" : "list-disc"
        } marker:text-slate-400 dark:marker:text-slate-500`}
      >
        {listItems.items.map((item, idx) => (
          <li key={idx} className="leading-relaxed">
            {renderInline(item, `${blockKey}-li-${keySuffix}-${idx}`)}
          </li>
        ))}
      </ListTag>
    );
    listItems = null;
  };

  lines.forEach((rawLine, index) => {
    const trimmed = rawLine.trim();

    if (!trimmed) {
      flushList(index);
      return;
    }

    const headingMatch = /^(#{1,3})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      flushList(index);
      const level = headingMatch[1].length;
      const headingText = headingMatch[2];
      const sizeClass =
        level === 1
          ? "mt-4 mb-1.5 text-lg font-semibold"
          : level === 2
          ? "mt-3.5 mb-1 text-base font-semibold"
          : "mt-3 mb-1 text-[15px] font-semibold";
      elements.push(
        <p key={`${blockKey}-h-${index}`} className={`${sizeClass} text-slate-950 dark:text-white`}>
          {renderInline(headingText, `${blockKey}-ht-${index}`)}
        </p>
      );
      return;
    }

    const bulletMatch = /^[-*•]\s+(.+)$/.exec(trimmed);
    if (bulletMatch) {
      if (listItems && listItems.ordered) {
        flushList(index);
      }
      if (!listItems) {
        listItems = { ordered: false, items: [] };
      }
      listItems.items.push(bulletMatch[1]);
      return;
    }

    const orderedMatch = /^\d+[.)]\s+(.+)$/.exec(trimmed);
    if (orderedMatch) {
      if (listItems && !listItems.ordered) {
        flushList(index);
      }
      if (!listItems) {
        listItems = { ordered: true, items: [] };
      }
      listItems.items.push(orderedMatch[1]);
      return;
    }

    flushList(index);
    elements.push(
      <p key={`${blockKey}-p-${index}`} className="my-2 leading-[1.65] first:mt-0 last:mb-0">
        {renderInline(rawLine, `${blockKey}-pt-${index}`)}
      </p>
    );
  });

  flushList(lines.length);
  return elements;
}

export function MessageContent({ text }: MessageContentProps) {
  const segments = splitCodeBlocks(text);

  return (
    <div className="text-[15px] text-slate-800 dark:text-slate-200">
      {segments.map((segment, index) =>
        segment.type === "code" ? (
          <CodeBlock key={`seg-${index}`} lang={segment.lang || "code"} content={segment.content} />
        ) : (
          <div key={`seg-${index}`}>{renderProseBlock(segment.content, `seg-${index}`)}</div>
        )
      )}
    </div>
  );
}
