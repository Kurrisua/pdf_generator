import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { load } from "cheerio";
import hljs from "highlight.js";
import MarkdownIt from "markdown-it";
import markdownItAnchor from "markdown-it-anchor";
import markdownItDeflist from "markdown-it-deflist";
import markdownItFootnote from "markdown-it-footnote";
import markdownItTaskLists from "markdown-it-task-lists";
import { renderMathSvg } from "./math-svg";
import type { AssetWarning } from "../../shared/types";

const WINDOWS_ABSOLUTE_PATH = /^[a-zA-Z]:[\\/]/;
const WINDOWS_ENCODED_ABSOLUTE_PATH = /^[a-zA-Z]:(%5C|%2F)/i;
const FILE_PROTOCOL = /^file:\/\//i;
const NETWORK_PROTOCOL = /^(https?:)?\/\//i;
const DATA_PROTOCOL = /^data:/i;
const PAGE_BREAK_COMMENT = /<!--\s*pagebreak\s*-->/gi;
const DISPLAY_MATH_BLOCK = /\$\$([\s\S]*?)\$\$/g;
const REFERENCE_IMAGE_PATTERN = /^([ \t]{0,3}\[[^\]]+\]:[ \t]*)(.+)$/gm;
const IMAGE_EXTENSION_PATTERN = /\.(png|apng|jpg|jpeg|gif|webp|bmp|svg|ico|tif|tiff|avif)([#?].*)?$/i;
const REFERENCE_IMAGE_USAGE_PATTERN = /!\[([^\]]*)\]\[([^\]]*)\]/g;
const OBSIDIAN_IMAGE_EMBED_PATTERN = /!\[\[([^\]]+)\]\]/g;
const HEADING_PATTERN = /^(#{1,6})\s+(.+)$/;
const SECTION_BREAK_PATTERN = /^(#{1,6})\s+|^---\s*$|^___\s*$|^\*\*\*\s*$/;
const CODE_FENCE_PATTERN = /^(`{3,}|~{3,})/;
const CODE_FENCE_ARTIFACT_PATTERN = /^[“”"'`]*鈥[?？]?[“”"'`]*$/;
const INDENT_ARTIFACT_PATTERN = /聽/g;

function slugify(input: string) {
  return input
    .trim()
    .toLowerCase()
    .replace(/<\/?[^>]+>/g, "")
    .replace(/[^\p{Letter}\p{Number}\s-]/gu, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

function highlightCode(code: string, language?: string) {
  const normalizedLanguage = language?.trim().toLowerCase();

  if (normalizedLanguage && hljs.getLanguage(normalizedLanguage)) {
    return hljs.highlight(code, { language: normalizedLanguage, ignoreIllegals: true }).value;
  }

  return hljs.highlightAuto(code).value;
}

function markdownItMathSvg(md: any) {
  md.block.ruler.before("fence", "math_display", mathDisplayBlock, {
    alt: ["paragraph", "reference", "blockquote", "list"]
  });
  md.inline.ruler.before("escape", "math_inline", mathInline);

  md.renderer.rules.math_display = (tokens: any[], idx: number) =>
    renderMathMarkup(tokens[idx].content, true);
  md.renderer.rules.math_inline = (tokens: any[], idx: number) =>
    renderMathMarkup(tokens[idx].content, false);
}

function mathDisplayBlock(state: any, startLine: number, endLine: number, silent: boolean) {
  const start = state.bMarks[startLine] + state.tShift[startLine];
  const max = state.eMarks[startLine];
  const line = state.src.slice(start, max);
  const markerOffset = line.search(/\S/);

  if (markerOffset === -1 || !line.startsWith("$$", markerOffset)) {
    return false;
  }

  const openingContent = line.slice(markerOffset + 2);
  const sameLineClose = findClosingDisplayDelimiter(openingContent, 0);

  if (sameLineClose !== -1 && openingContent.slice(sameLineClose + 2).trim() === "") {
    if (silent) {
      return true;
    }

    const token = state.push("math_display", "math", 0);
    token.block = true;
    token.content = openingContent.slice(0, sameLineClose).trim();
    token.map = [startLine, startLine + 1];
    state.line = startLine + 1;
    return true;
  }

  let nextLine = startLine + 1;
  const contentLines = [openingContent];

  while (nextLine < endLine) {
    const lineStart = state.bMarks[nextLine] + state.tShift[nextLine];
    const lineMax = state.eMarks[nextLine];
    const currentLine = state.src.slice(lineStart, lineMax);
    const closeIndex = findClosingDisplayDelimiter(currentLine, 0);

    if (closeIndex !== -1 && currentLine.slice(closeIndex + 2).trim() === "") {
      contentLines.push(currentLine.slice(0, closeIndex));

      if (silent) {
        return true;
      }

      const token = state.push("math_display", "math", 0);
      token.block = true;
      token.content = contentLines.join("\n").trim();
      token.map = [startLine, nextLine + 1];
      state.line = nextLine + 1;
      return true;
    }

    contentLines.push(currentLine);
    nextLine += 1;
  }

  return false;
}

function mathInline(state: any, silent: boolean) {
  const start = state.pos;

  if (state.src.charCodeAt(start) !== 0x24 || state.src.charCodeAt(start + 1) === 0x24) {
    return false;
  }

  if (start > 0 && state.src.charCodeAt(start - 1) === 0x5c) {
    return false;
  }

  let end = start + 1;
  while (end < state.posMax) {
    const charCode = state.src.charCodeAt(end);

    if (charCode === 0x0a || charCode === 0x0d) {
      return false;
    }

    if (charCode === 0x24 && state.src.charCodeAt(end - 1) !== 0x5c) {
      const content = state.src.slice(start + 1, end);
      if (!content.trim() || /^\s|\s$/.test(content)) {
        return false;
      }

      if (!silent) {
        const token = state.push("math_inline", "math", 0);
        token.content = content;
      }

      state.pos = end + 1;
      return true;
    }

    end += 1;
  }

  return false;
}

function findClosingDisplayDelimiter(input: string, startIndex: number) {
  let index = startIndex;

  while (index < input.length) {
    const closeIndex = input.indexOf("$$", index);
    if (closeIndex === -1) {
      return -1;
    }

    if (closeIndex === 0 || input[closeIndex - 1] !== "\\") {
      return closeIndex;
    }

    index = closeIndex + 2;
  }

  return -1;
}

function renderMathMarkup(texSource: string, displayMode: boolean) {
  const normalizedTex = displayMode ? normalizeDisplayMath(texSource) : texSource.trim();
  const svgMarkup = renderMathSvg(normalizedTex, displayMode);

  if (!svgMarkup) {
    const fallbackClass = displayMode ? "math-display-fallback" : "math-inline-fallback";
    const fallbackContent = escapeHtmlText(normalizedTex);
    return displayMode
      ? `<pre class="${fallbackClass}"><code>${fallbackContent}</code></pre>`
      : `<code class="${fallbackClass}">${fallbackContent}</code>`;
  }

  const className = displayMode ? "math-display-svg" : "math-inline-svg";
  return `<span class="${className}" data-tex-source="${escapeHtmlAttribute(normalizedTex)}">${svgMarkup}</span>`;
}

const markdown = new MarkdownIt({
  html: true,
  breaks: false,
  linkify: true,
  typographer: true,
  highlight(code: string, language?: string) {
    const highlighted = highlightCode(code, language);
    const languageClass = language ? `language-${language}` : "language-plain";
    return `<pre class="hljs ${languageClass}"><code class="hljs ${languageClass}">${highlighted}</code></pre>`;
  }
})
  .use(markdownItMathSvg)
  .use(markdownItFootnote)
  .use(markdownItDeflist)
  .use(markdownItTaskLists, {
    enabled: true,
    label: true,
    labelAfter: true
  })
  .use(markdownItAnchor, {
    slugify
  });

const originalFenceRenderer =
  markdown.renderer.rules.fence ??
  ((tokens: any[], idx: number, options: unknown, _env: unknown, self: any) =>
    self.renderToken(tokens, idx, options, _env));

markdown.renderer.rules.fence = (
  tokens: any[],
  idx: number,
  options: unknown,
  env: unknown,
  self: any
) => {
  const token = tokens[idx];
  const info = token.info.trim().toLowerCase();

  if (info === "mermaid") {
    return `<div class="mermaid-block" data-mermaid-source="${escapeHtmlAttribute(token.content)}"></div>`;
  }

  return originalFenceRenderer(tokens, idx, options, env, self);
};

function normalizeFsPath(input: string): string {
  return input.replace(/\//g, path.sep);
}

function tryDecodePath(input: string): string {
  try {
    return decodeURIComponent(input);
  } catch {
    return input;
  }
}

function stripWrappingDelimiters(input: string) {
  return input.trim().replace(/^<|>$/g, "");
}

function normalizeCandidateSource(source: string): string {
  const decoded = tryDecodePath(source.trim());
  return decoded.replaceAll("\\", path.sep);
}

function isLikelyLocalPath(source: string): boolean {
  if (WINDOWS_ABSOLUTE_PATH.test(source)) {
    return true;
  }

  if (source.startsWith("./") || source.startsWith("../") || source.startsWith(".\\")) {
    return true;
  }

  if (source.startsWith("\\\\")) {
    return true;
  }

  if (!source.includes("://") && !source.startsWith("#") && IMAGE_EXTENSION_PATTERN.test(source)) {
    return true;
  }

  return false;
}

function isLikelyAbsoluteImagePath(source: string): boolean {
  const trimmed = stripWrappingDelimiters(source);
  const decoded = tryDecodePath(trimmed);

  if (!(WINDOWS_ABSOLUTE_PATH.test(decoded) || WINDOWS_ENCODED_ABSOLUTE_PATH.test(trimmed) || decoded.startsWith("\\\\"))) {
    return false;
  }

  return IMAGE_EXTENSION_PATTERN.test(decoded);
}

function isLocalFileProtocolImage(source: string) {
  const trimmed = stripWrappingDelimiters(source);
  if (!FILE_PROTOCOL.test(trimmed)) {
    return false;
  }

  try {
    const parsedUrl = new URL(trimmed);
    return IMAGE_EXTENSION_PATTERN.test(parsedUrl.pathname);
  } catch {
    return false;
  }
}

function toResolvedImageUrl(source: string) {
  const trimmed = stripWrappingDelimiters(source);

  if (isLocalFileProtocolImage(trimmed)) {
    try {
      return pathToFileURL(fileURLToPath(trimmed)).toString();
    } catch {
      return null;
    }
  }

  if (!isLikelyAbsoluteImagePath(trimmed)) {
    return null;
  }

  const normalizedPath = normalizeFsPath(tryDecodePath(trimmed));
  return pathToFileURL(normalizedPath).toString();
}

export function resolveAssetSource(
  source: string,
  markdownFilePath: string | null
): { resolvedSrc: string; warning?: AssetWarning } {
  const trimmed = source.trim();
  const normalizedSource = normalizeCandidateSource(trimmed);

  if (!trimmed || NETWORK_PROTOCOL.test(trimmed) || DATA_PROTOCOL.test(trimmed)) {
    return { resolvedSrc: trimmed };
  }

  let candidatePath: string | null = null;

  if (FILE_PROTOCOL.test(normalizedSource)) {
    try {
      candidatePath = fileURLToPath(normalizedSource);
    } catch {
      candidatePath = null;
    }
  } else if (WINDOWS_ABSOLUTE_PATH.test(normalizedSource) || WINDOWS_ENCODED_ABSOLUTE_PATH.test(trimmed)) {
    candidatePath = normalizeFsPath(normalizedSource);
  } else if (isLikelyLocalPath(normalizedSource) && markdownFilePath) {
    candidatePath = path.resolve(path.dirname(markdownFilePath), normalizeFsPath(normalizedSource));
  }

  if (!candidatePath) {
    return { resolvedSrc: trimmed };
  }

  if (fs.existsSync(candidatePath)) {
    return {
      resolvedSrc: pathToFileURL(candidatePath).toString()
    };
  }

  return {
    resolvedSrc: trimmed,
    warning: {
      originalSrc: trimmed,
      resolvedPath: candidatePath,
      message: "找不到本地资源文件。"
    }
  };
}

function preprocessMarkdown(markdownRaw: string) {
  return rewriteReferenceStyleImages(
    rewriteObsidianImageEmbeds(
      rewriteMarkdownImagePaths(restoreFlattenedCodeSections(repairDisplayMath(markdownRaw)))
    )
  ).replace(PAGE_BREAK_COMMENT, "\n\n<div class=\"page-break-marker\"></div>\n\n");
}

function rewriteMarkdownImagePaths(markdownRaw: string) {
  let result = "";
  let cursor = 0;

  while (cursor < markdownRaw.length) {
    const imageStart = markdownRaw.indexOf("![", cursor);
    if (imageStart === -1) {
      result += markdownRaw.slice(cursor);
      break;
    }

    result += markdownRaw.slice(cursor, imageStart);
    const parsed = parseInlineImage(markdownRaw, imageStart);

    if (
      !parsed ||
      !(isLikelyAbsoluteImagePath(parsed.destination) || isLocalFileProtocolImage(parsed.destination))
    ) {
      result += markdownRaw.slice(imageStart, imageStart + 2);
      cursor = imageStart + 2;
      continue;
    }

    const fileUrl = toResolvedImageUrl(parsed.destination);
    if (!fileUrl) {
      result += markdownRaw.slice(imageStart, imageStart + 2);
      cursor = imageStart + 2;
      continue;
    }

    result += `<img src="${fileUrl}" alt="${escapeHtmlAttribute(parsed.altText)}" />`;
    cursor = parsed.endIndex;
  }

  return result;
}

function rewriteReferenceStyleImages(markdownRaw: string) {
  const definitions = collectImageReferenceDefinitions(markdownRaw);
  if (definitions.size === 0) {
    return markdownRaw;
  }

  const rewritten = markdownRaw.replace(
    REFERENCE_IMAGE_USAGE_PATTERN,
    (fullMatch, altText: string, referenceId: string) => {
      const normalizedReferenceId = normalizeReferenceId(referenceId || altText);
      const fileUrl = definitions.get(normalizedReferenceId);
      if (!fileUrl) {
        return fullMatch;
      }

      return `<img src="${fileUrl}" alt="${escapeHtmlAttribute(altText)}" />`;
    }
  );

  return rewritten.replace(REFERENCE_IMAGE_PATTERN, (fullMatch, _prefix: string, rawTarget: string) => {
    const destination = extractReferenceDestination(rawTarget);
    if (!destination || !(isLikelyAbsoluteImagePath(destination) || isLocalFileProtocolImage(destination))) {
      return fullMatch;
    }

    return "";
  });
}

function rewriteObsidianImageEmbeds(markdownRaw: string) {
  return markdownRaw.replace(OBSIDIAN_IMAGE_EMBED_PATTERN, (fullMatch, rawBody: string) => {
    const [rawTargetPart, ...rawOptionParts] = rawBody.split("|");
    const targetPart = rawTargetPart?.trim();
    if (!targetPart || !IMAGE_EXTENSION_PATTERN.test(targetPart)) {
      return fullMatch;
    }

    const options = rawOptionParts.map((part) => part.trim()).filter(Boolean);
    const sizeAttributes = buildImageSizeAttributes(options);
    const altText = path.basename(targetPart).replace(IMAGE_EXTENSION_PATTERN, "");

    return `<img src="${escapeHtmlAttribute(targetPart)}" alt="${escapeHtmlAttribute(altText)}"${sizeAttributes} />`;
  });
}

function repairDisplayMath(markdownRaw: string) {
  return markdownRaw.replace(DISPLAY_MATH_BLOCK, (_fullMatch, mathBody: string) => {
    const repairedBody = normalizeDisplayMath(mathBody);

    return `$$${repairedBody}$$`;
  });
}

function normalizeDisplayMath(mathBody: string) {
  return normalizeMathEnvironmentRows(
    mathBody
      .replace(/(?<!\\)\\\s*$/gm, "\\\\")
      .replace(/\\\r?\n(?=\s*[^\\\s])/g, "\\\\\n")
      .replace(/\s\\\s(?=[^\\\s])/g, " \\\\ ")
  );
}

function normalizeMathEnvironmentRows(mathBody: string) {
  return mathBody.replace(
    /\\begin\{(aligned|align\*?|cases|matrix|pmatrix|bmatrix|Bmatrix|vmatrix|Vmatrix|array)\}([\s\S]*?)\\end\{\1\}/g,
    (_fullMatch, environmentName: string, environmentBody: string) => {
      const normalizedBody = environmentBody
        .replace(/\\\r?\n(?=\s*[^\\\s])/g, "\\\\\n")
        .replace(/\s\\\s(?=[^\\\s])/g, " \\\\ ")
        .replace(/(?<!\\)\\\s*$/gm, "\\\\");

      return `\\begin{${environmentName}}${normalizedBody}\\end{${environmentName}}`;
    }
  );
}

function restoreFlattenedCodeSections(markdownRaw: string) {
  const lines = markdownRaw.split(/\r?\n/);
  const output: string[] = [];
  let lineIndex = 0;
  let inFence = false;

  while (lineIndex < lines.length) {
    const line = lines[lineIndex];

    if (CODE_FENCE_PATTERN.test(line.trim())) {
      inFence = !inFence;
      output.push(line);
      lineIndex += 1;
      continue;
    }

    if (inFence) {
      output.push(line);
      lineIndex += 1;
      continue;
    }

    const headingMatch = line.match(HEADING_PATTERN);
    if (!headingMatch) {
      output.push(line);
      lineIndex += 1;
      continue;
    }

    output.push(line);
    lineIndex += 1;

    const sectionStart = lineIndex;
    while (lineIndex < lines.length && !SECTION_BREAK_PATTERN.test(lines[lineIndex])) {
      lineIndex += 1;
    }

    const sectionLines = lines.slice(sectionStart, lineIndex);
    output.push(...restoreCodeBlocksInSection(sectionLines, headingMatch[2].trim()));
  }

  return output.join("\n");
}

function restoreCodeBlocksInSection(sectionLines: string[], headingText: string) {
  if (sectionLines.length === 0) {
    return sectionLines;
  }

  const inferredSectionLanguage = inferCodeLanguageFromHeading(headingText);
  const restored: string[] = [];
  let cursor = 0;

  while (cursor < sectionLines.length) {
    const explicitFence = getFenceMarker(sectionLines[cursor]);
    if (explicitFence) {
      const fenceStart = cursor;
      cursor += 1;

      while (cursor < sectionLines.length) {
        if (isClosingFence(sectionLines[cursor], explicitFence)) {
          cursor += 1;
          break;
        }
        cursor += 1;
      }

      restored.push(...sectionLines.slice(fenceStart, cursor));
      continue;
    }

    if (!sectionLines[cursor].trim()) {
      restored.push(sectionLines[cursor]);
      cursor += 1;
      continue;
    }

    const paragraphStart = cursor;
    while (cursor < sectionLines.length && sectionLines[cursor].trim() && !getFenceMarker(sectionLines[cursor])) {
      cursor += 1;
    }

    const paragraphLines = sectionLines.slice(paragraphStart, cursor).map((line) => normalizeFlattenedCodeLine(line));
    const nonEmptyParagraphLines = paragraphLines.filter((line) => line.trim() && !CODE_FENCE_ARTIFACT_PATTERN.test(line.trim()));

    if (
      inferredSectionLanguage &&
      paragraphStart === 0 &&
      cursor === sectionLines.length &&
      (sectionLooksLikeCode(paragraphLines) || nonEmptyParagraphLines.length >= 4)
    ) {
      restored.push(...wrapAsFence(paragraphLines, inferredSectionLanguage));
      continue;
    }

    if (paragraphLooksLikeCode(paragraphLines)) {
      restored.push(...wrapAsFence(paragraphLines, inferredSectionLanguage || inferCodeLanguageFromParagraph(paragraphLines)));
    } else {
      restored.push(...paragraphLines);
    }
  }

  return restored;
}

function getFenceMarker(line: string) {
  const match = line.trim().match(/^(`{3,}|~{3,})/);
  return match?.[1] ?? null;
}

function isClosingFence(line: string, marker: string) {
  return line.trim() === marker;
}

function normalizeFlattenedCodeLine(line: string) {
  return line.replace(INDENT_ARTIFACT_PATTERN, "    ").replace(/\s+$/g, "");
}

function sectionLooksLikeCode(lines: string[]) {
  const nonEmptyLines = lines.filter((line) => line.trim());
  if (nonEmptyLines.length < 3) {
    return false;
  }

  const codeLikeLineCount = nonEmptyLines.filter((line) => lineLooksLikeCode(line)).length;
  return codeLikeLineCount / nonEmptyLines.length >= 0.7;
}

function paragraphLooksLikeCode(lines: string[]) {
  const nonEmptyLines = lines.filter((line) => line.trim());
  if (nonEmptyLines.length < 2) {
    return false;
  }

  if (nonEmptyLines.some((line) => /^[-*+] |\d+\. |> |\|/.test(line.trim()))) {
    return false;
  }

  if (nonEmptyLines.every((line) => CODE_FENCE_ARTIFACT_PATTERN.test(line.trim()))) {
    return false;
  }

  const codeLikeLineCount = nonEmptyLines.filter((line) => lineLooksLikeCode(line)).length;
  return codeLikeLineCount / nonEmptyLines.length >= 0.6;
}

function lineLooksLikeCode(line: string) {
  const trimmed = line.trim();
  if (!trimmed || CODE_FENCE_ARTIFACT_PATTERN.test(trimmed)) {
    return false;
  }

  if (
    /^(from |import |export |class |def |const |let |var |function |if __name__ == |SELECT |WITH |FROM |WHERE |ORDER BY |LEFT JOIN |#!\/|set -e|pandoc |echo |\{|\}|\[|\]|<\?xml|<!DOCTYPE|<html|<head|<body|<div|fn |match )/i.test(
      trimmed
    )
  ) {
    return true;
  }

  if (/^\d{3}:\s/.test(trimmed)) {
    return true;
  }

  if (/^(return |console\.|print\(|rows?_|INPUT=|OUTPUT=|<meta|<\/)/i.test(trimmed)) {
    return true;
  }

  const codeTokenCount = [
    /[{}[\];]/,
    /=>/,
    /\b[A-Za-z_][\w$]*\s*\(/,
    /\b(and|or|not|null|true|false|None|True|False)\b/,
    /=/,
    /::/,
    /&&|\|\|/,
    /\$\{/
  ].filter((pattern) => pattern.test(trimmed)).length;

  return codeTokenCount >= 2 || /^[ \t]{2,}\S/.test(line);
}

function wrapAsFence(lines: string[], language: string | null) {
  const cleanedLines = trimFenceArtifacts(lines);
  if (cleanedLines.length === 0) {
    return lines;
  }

  const fenceHeader = language ? `\`\`\`${language}` : "```";
  return [fenceHeader, ...cleanedLines, "```"];
}

function trimFenceArtifacts(lines: string[]) {
  let start = 0;
  let end = lines.length;

  while (start < end && (!lines[start].trim() || CODE_FENCE_ARTIFACT_PATTERN.test(lines[start].trim()))) {
    start += 1;
  }

  while (end > start && (!lines[end - 1].trim() || CODE_FENCE_ARTIFACT_PATTERN.test(lines[end - 1].trim()))) {
    end -= 1;
  }

  return lines.slice(start, end).filter((line) => !CODE_FENCE_ARTIFACT_PATTERN.test(line.trim()));
}

function inferCodeLanguageFromHeading(headingText: string) {
  const normalizedHeading = headingText.trim().toLowerCase();
  const headingTokens = normalizedHeading.split(/\s+/);
  const lastToken = headingTokens[headingTokens.length - 1] ?? "";

  if (lastToken === "python") return "python";
  if (lastToken === "javascript" || lastToken === "js") return "javascript";
  if (lastToken === "json") return "json";
  if (lastToken === "xml") return "xml";
  if (lastToken === "html") return "html";
  if (lastToken === "sql") return "sql";
  if (lastToken === "bash" || lastToken === "shell") return "bash";
  if (lastToken === "rust") return "rust";

  return null;
}

function inferCodeLanguageFromParagraph(lines: string[]) {
  const sample = lines.join("\n");

  if (/^#!/m.test(sample) || /\bpandoc\b/.test(sample)) return "bash";
  if (/\bfrom \w+ import\b/.test(sample) || /\bdef \w+\(/.test(sample) || /\bif __name__ ==/.test(sample)) return "python";
  if (/\bconsole\.log\b/.test(sample) || /\bclass \w+/.test(sample) || /\bconst\b/.test(sample)) return "javascript";
  if (/^\s*\{[\s\S]*:\s*[\s\S]*\}\s*$/m.test(sample)) return "json";
  if (/^<\?xml/m.test(sample) || /<\/\w+>/.test(sample)) return "xml";
  if (/<!DOCTYPE html>|<html/i.test(sample)) return "html";
  if (/\bSELECT\b|\bWITH\b|\bORDER BY\b/i.test(sample)) return "sql";
  if (/\bfn \w+\(/.test(sample) || /\bmatch \w+/.test(sample)) return "rust";

  return null;
}

export function renderMarkdown(markdownRaw: string, markdownFilePath: string | null): {
  resolvedHtml: string;
  assetWarnings: AssetWarning[];
} {
  const rendered = markdown.render(preprocessMarkdown(markdownRaw));
  const $ = load(rendered);
  const assetWarnings: AssetWarning[] = [];

  replaceKatexWithSvg($);

  $("img").each((_, element) => {
    const src = $(element).attr("src");
    if (!src) {
      return;
    }

    const result = resolveAssetSource(src, markdownFilePath);
    $(element).attr("src", result.resolvedSrc);

    if (result.warning) {
      assetWarnings.push(result.warning);
    }
  });

  $("details").attr("open", "open");

  $("table").each((_, table) => {
    const tableElement = $(table);
    if (!tableElement.children("thead").length) {
      const firstRow = tableElement.find("tr").first();
      if (firstRow.length > 0 && firstRow.children("th").length > 0) {
        firstRow.wrap("<thead></thead>");
      }
    }
  });

  return {
    resolvedHtml: $.html(),
    assetWarnings
  };
}

function replaceKatexWithSvg($: ReturnType<typeof load>) {
  $(".katex-display").each((_, element) => {
    const texSource = extractKatexTexSource($, element);
    if (!texSource) {
      return;
    }

    const svgMarkup = renderMathSvg(texSource, true);
    if (!svgMarkup) {
      return;
    }

    $(element).replaceWith(
      `<span class="math-display-svg" data-tex-source="${escapeHtmlAttribute(texSource)}">${svgMarkup}</span>`
    );
  });

  $(".katex").each((_, element) => {
    const katexElement = $(element);
    if (katexElement.parents(".math-display-svg").length > 0 || katexElement.parents(".katex-display").length > 0) {
      return;
    }

    const texSource = extractKatexTexSource($, element);
    if (!texSource) {
      return;
    }

    const svgMarkup = renderMathSvg(texSource, false);
    if (!svgMarkup) {
      return;
    }

    katexElement.replaceWith(
      `<span class="math-inline-svg" data-tex-source="${escapeHtmlAttribute(texSource)}">${svgMarkup}</span>`
    );
  });
}

function extractKatexTexSource($: ReturnType<typeof load>, element: any) {
  const annotation = $(element).find('annotation[encoding="application/x-tex"]').first();
  const texSource = annotation.text().trim();
  return texSource || null;
}

function escapeHtmlAttribute(input: string) {
  return input
    .replaceAll("&", "&amp;")
    .replaceAll("\"", "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function escapeHtmlText(input: string) {
  return input
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function parseInlineImage(markdownRaw: string, startIndex: number) {
  if (!markdownRaw.startsWith("![", startIndex)) {
    return null;
  }

  let altEnd = startIndex + 2;
  while (altEnd < markdownRaw.length) {
    if (markdownRaw[altEnd] === "]" && markdownRaw[altEnd - 1] !== "\\") {
      break;
    }
    altEnd += 1;
  }

  if (altEnd >= markdownRaw.length || markdownRaw[altEnd + 1] !== "(") {
    return null;
  }

  const altText = markdownRaw.slice(startIndex + 2, altEnd);
  const destinationStart = altEnd + 2;
  const parsedDestination = parseDestination(markdownRaw, destinationStart);
  if (!parsedDestination) {
    return null;
  }

  return {
    altText,
    destination: parsedDestination.destination,
    endIndex: parsedDestination.endIndex
  };
}

function parseDestination(input: string, startIndex: number) {
  if (startIndex >= input.length) {
    return null;
  }

  if (input[startIndex] === "<") {
    const closeIndex = input.indexOf(">", startIndex + 1);
    if (closeIndex === -1 || input[closeIndex + 1] !== ")") {
      return null;
    }

    return {
      destination: input.slice(startIndex, closeIndex + 1),
      endIndex: closeIndex + 2
    };
  }

  let depth = 0;
  let index = startIndex;

  while (index < input.length) {
    const char = input[index];
    const prev = input[index - 1];

    if (char === "\n") {
      return null;
    }

    if (char === "(" && prev !== "\\") {
      depth += 1;
    } else if (char === ")" && prev !== "\\") {
      if (depth === 0) {
        return {
          destination: input.slice(startIndex, index),
          endIndex: index + 1
        };
      }

      depth -= 1;
    }

    index += 1;
  }

  return null;
}

function extractReferenceDestination(rawTarget: string) {
  const trimmed = rawTarget.trimStart();
  if (!trimmed) {
    return null;
  }

  if (trimmed.startsWith("<")) {
    const closeIndex = trimmed.indexOf(">");
    return closeIndex === -1 ? null : trimmed.slice(0, closeIndex + 1);
  }

  const whitespaceIndex = trimmed.search(/\s/);
  return whitespaceIndex === -1 ? trimmed : trimmed.slice(0, whitespaceIndex);
}

function collectImageReferenceDefinitions(markdownRaw: string) {
  const definitions = new Map<string, string>();

  markdownRaw.replace(REFERENCE_IMAGE_PATTERN, (fullMatch, prefix: string, rawTarget: string) => {
    const destination = extractReferenceDestination(rawTarget);
    if (!destination || !(isLikelyAbsoluteImagePath(destination) || isLocalFileProtocolImage(destination))) {
      return fullMatch;
    }

    const match = prefix.match(/\[([^\]]+)\]/);
    const referenceId = match?.[1];
    if (!referenceId) {
      return fullMatch;
    }

    const resolvedDestination = toResolvedImageUrl(destination);
    if (!resolvedDestination) {
      return fullMatch;
    }

    definitions.set(normalizeReferenceId(referenceId), resolvedDestination);
    return fullMatch;
  });

  return definitions;
}

function normalizeReferenceId(referenceId: string) {
  return referenceId.trim().replace(/\s+/g, " ").toLowerCase();
}

function buildImageSizeAttributes(options: string[]) {
  if (options.length === 0) {
    return "";
  }

  const sizeOption = options.find((option) => /^\d+(x\d+)?$/i.test(option));
  if (!sizeOption) {
    return "";
  }

  const [width, height] = sizeOption.toLowerCase().split("x");
  const widthAttr = width ? ` width="${width}"` : "";
  const heightAttr = height ? ` height="${height}"` : "";
  return `${widthAttr}${heightAttr}`;
}
