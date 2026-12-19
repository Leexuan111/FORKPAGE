import type { Chapter } from "./types";

export const encodings = ["UTF-8", "GB18030", "UTF-16LE", "UTF-16BE"];

export function detect(bytes: Uint8Array) {
  if (bytes[0] === 255 && bytes[1] === 254) return "UTF-16LE";
  if (bytes[0] === 254 && bytes[1] === 255) return "UTF-16BE";
  if (bytes[0] === 239 && bytes[1] === 187 && bytes[2] === 191) return "UTF-8";
  const zeros = [0, 0];
  for (let i = 0; i < Math.min(4096, bytes.length); i++) {
    if (!bytes[i]) zeros[i % 2]++;
  }
  if (zeros[0] > zeros[1] * 2) return "UTF-16BE";
  if (zeros[1] > zeros[0] * 2) return "UTF-16LE";
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return "UTF-8";
  } catch {
    return "GB18030";
  }
}

const heading =
  /^(?:[【《[]?\s*(?:第\s*[零〇一二两三四五六七八九十百千万廿卅0-9０-９]+\s*[章节卷回部篇集]|卷[一二三四五六七八九十0-9]+|序章|序言|楔子|前言|引子|番外|尾声|终章|后记|大结局|chapter\s+\d+)|序$)/i;

export function parseChapters(raw: string): Chapter[] {
  const text = raw.replace(/\r\n?/g, "\n").trim();
  if (!text) return [];
  const chapters: Chapter[] = [];
  let title = "",
    start = 0;
  function flush(end: number) {
    const body = text.slice(start, end).trim();
    if (title && body) chapters.push({ title, text: body });
    else if (body) chapters.push({ title: "卷首", text: body });
  }
  for (const match of text.matchAll(/^.{1,80}$/gm)) {
    const line = match[0].trim();
    if (!heading.test(line)) continue;
    const previous = title;
    const count = chapters.length;
    flush(match.index);
    // 连续标题（例如卷名与章名）归在同一章，避免空正文。
    title =
      previous && chapters.length === count ? `${previous} · ${line}` : line;
    start = match.index! + match[0].length;
  }
  if (title) {
    if (text.slice(start).trim()) flush(text.length);
    else chapters.push({ title, text: title });
    return chapters;
  }
  while (start < text.length) {
    let end = Math.min(start + 4000, text.length);
    if (end < text.length) {
      const paragraph = text.lastIndexOf("\n", end);
      if (paragraph > start + 1500) end = paragraph + 1;
      else if (/[\uDC00-\uDFFF]/.test(text[end])) end++;
    }
    const body = text.slice(start, end).trim();
    if (body)
      chapters.push({ title: `临时章节 ${chapters.length + 1}`, text: body });
    start = end;
  }
  return chapters;
}
