export type Inline =
  | { type: "text"; value: string }
  | { type: "strong"; value: string }
  | { type: "em"; value: string }
  | { type: "code"; value: string }
  | { type: "link"; href: string; value: string };

export type Block =
  | { type: "p"; children: Inline[] }
  | { type: "h"; children: Inline[] }
  | { type: "ul"; items: Inline[][] }
  | { type: "ol"; items: Inline[][] }
  | { type: "table"; headers: Inline[][]; rows: Inline[][][] };

const LABELED_LINE = /^\s*(?:\*\*)?([A-Za-z][^*:\n]{1,46}?)(?:\*\*)?\s*:\s*(?:\*\*)?(.+?)(?:\*\*)?\s*$/;
const MEANING_BULLET = /^\s*[-*]\s+\*\*(.+?)\*\*\s+(.+)$/;
const TABLE_ROW = /^\s*\|(.+)\|\s*$/;
const TABLE_DIVIDER = /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/;

function tidy(text: string) {
  return text.replace(/[\u00a0\u202f\u2007]/g, " ").replace(/\u2011/g, "-").trim();
}

function splitResult(raw: string) {
  const cleaned = tidy(raw.replace(/\*\*/g, ""));
  const lastEquals = cleaned.match(/^(.*)=\s*(\d{1,2})\s*$/);
  if (lastEquals) {
    return { calculation: lastEquals[1].replace(/\s*(?:=|→|->)\s*$/, "").trim(), result: lastEquals[2] };
  }
  const lastArrow = cleaned.match(/^(.*?)(?:→|->)\s*(\d{1,2})\s*$/);
  if (lastArrow) return { calculation: lastArrow[1].trim(), result: lastArrow[2] };
  return { calculation: cleaned, result: "" };
}

function isCalculationLine(line: string) {
  const match = tidy(line).match(LABELED_LINE);
  if (!match) return false;
  return /\d/.test(match[2]) && /[=+→]|->/.test(match[2]);
}

function calculationTable(lines: string[]) {
  const rows = lines.map(line => {
    const match = tidy(line).match(LABELED_LINE)!;
    const { calculation, result } = splitResult(match[2]);
    return `| ${tidy(match[1])} | ${calculation} | ${result} |`;
  });
  return ["| Number | Calculation | Result |", "| --- | --- | --- |", ...rows].join("\n");
}

function meaningTable(lines: string[]) {
  const rows = lines.map(line => {
    const match = tidy(line).match(MEANING_BULLET)!;
    return `| ${tidy(match[1])} | ${tidy(match[2])} |`;
  });
  return ["| Number | Meaning |", "| --- | --- |", ...rows].join("\n");
}

function isMeaningHeading(line: string) {
  return /^(?:\*\*)?what that means(?:\*\*)?:?$/i.test(tidy(line));
}

export function normalizeAltaText(content: string) {
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  const out: string[] = [];
  for (let i = 0; i < lines.length; ) {
    if (isCalculationLine(lines[i])) {
      const block = [lines[i]];
      let j = i + 1;
      while (j < lines.length && (isCalculationLine(lines[j]) || tidy(lines[j]) === "")) {
        if (isCalculationLine(lines[j])) block.push(lines[j]);
        j += 1;
        if (j < lines.length && tidy(lines[j]) !== "" && !isCalculationLine(lines[j])) break;
      }
      if (block.length >= 1) {
        out.push(calculationTable(block), "");
        i = j;
        continue;
      }
    }

    if (isMeaningHeading(lines[i])) {
      let j = i + 1;
      while (j < lines.length && tidy(lines[j]) === "") j += 1;
      const bullets: string[] = [];
      while (j < lines.length && (MEANING_BULLET.test(tidy(lines[j])) || tidy(lines[j]) === "")) {
        if (MEANING_BULLET.test(tidy(lines[j]))) bullets.push(lines[j]);
        j += 1;
        if (j < lines.length && tidy(lines[j]) !== "" && !MEANING_BULLET.test(tidy(lines[j]))) break;
      }
      if (bullets.length > 0) {
        out.push(meaningTable(bullets), "");
        i = j;
        continue;
      }
    }

    out.push(lines[i]);
    i += 1;
  }
  return out.join("\n");
}

function parseInline(text: string): Inline[] {
  const nodes: Inline[] = [];
  const pattern = /(\*\*[^*]+?\*\*|\*[^*]+?\*|`[^`]+`|\[[^\]]+\]\([^)]+\)|(?:https?:\/\/[^\s]+)|(?<![\w/])\/[a-z0-9-]+)/gi;
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    const index = match.index ?? 0;
    if (index > last) nodes.push({ type: "text", value: text.slice(last, index) });
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      const inner = token.slice(2, -2);
      if (safeHref(inner)) nodes.push({ type: "link", href: inner, value: inner });
      else nodes.push({ type: "strong", value: inner });
    } else if (token.startsWith("*") && token.endsWith("*")) {
      nodes.push({ type: "em", value: token.slice(1, -1) });
    } else if (token.startsWith("`") && token.endsWith("`")) {
      nodes.push({ type: "code", value: token.slice(1, -1) });
    } else if (token.startsWith("[")) {
      const link = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      if (link && safeHref(link[2])) nodes.push({ type: "link", href: link[2], value: link[1] });
      else nodes.push({ type: "text", value: token });
    } else if (safeHref(token)) {
      nodes.push({ type: "link", href: token, value: token });
    } else {
      nodes.push({ type: "text", value: token });
    }
    last = index + token.length;
  }
  if (last < text.length) nodes.push({ type: "text", value: text.slice(last) });
  return nodes.length ? nodes : [{ type: "text", value: text }];
}

function safeHref(href: string) {
  return href.startsWith("/") || href.startsWith("https://") || href.startsWith("http://");
}

function splitRow(line: string) {
  return line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map(cell => parseInline(tidy(cell)));
}

export function parseAltaMarkdown(content: string): Block[] {
  const lines = normalizeAltaText(content).split("\n");
  const blocks: Block[] = [];
  for (let i = 0; i < lines.length; ) {
    const line = lines[i];
    if (tidy(line) === "") {
      i += 1;
      continue;
    }

    if (TABLE_ROW.test(line) && i + 1 < lines.length && TABLE_DIVIDER.test(lines[i + 1])) {
      const headers = splitRow(line);
      const rows: Inline[][][] = [];
      i += 2;
      while (i < lines.length && TABLE_ROW.test(lines[i])) {
        rows.push(splitRow(lines[i]));
        i += 1;
      }
      blocks.push({ type: "table", headers, rows });
      continue;
    }

    if (/^\s*[-*]\s+/.test(line)) {
      const items: Inline[][] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        items.push(parseInline(lines[i].replace(/^\s*[-*]\s+/, "")));
        i += 1;
      }
      blocks.push({ type: "ul", items });
      continue;
    }

    if (/^\s*\d+\.\s+/.test(line)) {
      const items: Inline[][] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(parseInline(lines[i].replace(/^\s*\d+\.\s+/, "")));
        i += 1;
      }
      blocks.push({ type: "ol", items });
      continue;
    }

    const heading = line.match(/^\s{0,3}#{1,3}\s+(.+)$/) || line.match(/^\s*\*\*(.+)\*\*\s*$/);
    if (heading) {
      blocks.push({ type: "h", children: parseInline(heading[1]) });
      i += 1;
      continue;
    }

    const para = [line];
    i += 1;
    while (
      i < lines.length &&
      tidy(lines[i]) !== "" &&
      !TABLE_ROW.test(lines[i]) &&
      !/^\s*[-*]\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i]) &&
      !/^\s{0,3}#{1,3}\s+/.test(lines[i])
    ) {
      para.push(lines[i]);
      i += 1;
    }
    blocks.push({ type: "p", children: parseInline(para.join(" ")) });
  }
  return blocks;
}
