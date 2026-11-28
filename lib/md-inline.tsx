import { Fragment, type ReactNode } from "react";

/** Approved copy carries light markdown (links, bold). This renders exactly
 * those two constructs as React nodes and passes every other character
 * through untouched — no invented formatting, no HTML from copy. */
const TOKEN = /\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*/g;

export function renderInlineCopy(text: string, keyPrefix = "md"): ReactNode {
  const nodes: ReactNode[] = [];
  let last = 0;
  let key = 0;
  TOKEN.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = TOKEN.exec(text)) !== null) {
    if (match.index > last) {
      nodes.push(<Fragment key={`${keyPrefix}-t${key++}`}>{text.slice(last, match.index)}</Fragment>);
    }
    if (match[1] !== undefined) {
      nodes.push(
        <a key={`${keyPrefix}-a${key++}`} href={match[2]}>
          {match[1]}
        </a>,
      );
    } else if (match[3] !== undefined) {
      nodes.push(<strong key={`${keyPrefix}-b${key++}`}>{match[3]}</strong>);
    }
    last = match.index + match[0].length;
  }
  if (last < text.length) {
    nodes.push(<Fragment key={`${keyPrefix}-e${key++}`}>{text.slice(last)}</Fragment>);
  }
  if (nodes.length === 0) return text;
  return nodes;
}
