import type { ReactNode } from 'react';

/**
 * Safe lightweight Markdown renderer for assistant replies.
 * Renders **bold**, *italic*, `code`, bullet lists, and numbered lists as pure React nodes
 * with ZERO raw HTML execution (XSS-safe).
 */
function renderInline(text: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-[#161616]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return <em key={idx}>{part.slice(1, -1)}</em>;
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="rounded bg-[#F4F4F0] px-1.5 py-0.5 font-mono text-[13px] text-[#C83D0B]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

export function SafeMarkdown({ text }: { text: string }) {
  const lines = text.split('\n');
  const blocks: ReactNode[] = [];
  let listItems: string[] = [];
  let ordered = false;

  const flushList = (key: string) => {
    if (listItems.length === 0) return;
    if (ordered) {
      blocks.push(
        <ol key={key} className="my-1.5 list-decimal space-y-1 pl-5">
          {listItems.map((item, i) => (
            <li key={i}>{renderInline(item)}</li>
          ))}
        </ol>,
      );
    } else {
      blocks.push(
        <ul key={key} className="my-1.5 list-disc space-y-1 pl-5">
          {listItems.map((item, i) => (
            <li key={i}>{renderInline(item)}</li>
          ))}
        </ul>,
      );
    }
    listItems = [];
  };

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    const bulletMatch = line.match(/^[-•*]\s+(.+)$/);
    const numMatch = line.match(/^\d+[.)]\s+(.+)$/);

    if (bulletMatch) {
      if (ordered) flushList(`ol-${idx}`);
      ordered = false;
      listItems.push(bulletMatch[1]);
    } else if (numMatch) {
      if (!ordered && listItems.length > 0) flushList(`ul-${idx}`);
      ordered = true;
      listItems.push(numMatch[1]);
    } else {
      flushList(`list-${idx}`);
      if (line === '') {
        blocks.push(<div key={`sp-${idx}`} className="h-2" />);
      } else {
        blocks.push(
          <p key={`p-${idx}`} className="leading-relaxed">
            {renderInline(rawLine)}
          </p>,
        );
      }
    }
  });
  flushList('list-end');

  return <div className="space-y-0.5 text-[15px] text-[#161616]">{blocks}</div>;
}
