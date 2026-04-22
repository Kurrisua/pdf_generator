import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import type { AssetWarning, StylePresetValues } from "../../shared/types";

type RenderMode = "preview" | "print";

function getCodePalette(codeTheme: StylePresetValues["codeTheme"]) {
  if (codeTheme === "dark") {
    return {
      background: "#0f172a",
      color: "#e2e8f0",
      border: "#1e293b",
      lineNumber: "#94a3b8"
    };
  }

  return {
    background: "#f8fafc",
    color: "#1e293b",
    border: "#dbe3ef",
    lineNumber: "#64748b"
  };
}

function getBreakBehavior(allowSplit: boolean) {
  return allowSplit ? "auto" : "avoid";
}

function readTextAsset(filePath: string) {
  return fs.readFileSync(filePath, "utf8");
}

function resolvePackageAsset(packageEntry: string, relativeSegments: string[]) {
  return path.resolve(path.dirname(require.resolve(packageEntry)), ...relativeSegments);
}

function rewriteCssUrls(css: string, sourceFilePath: string) {
  const sourceDir = path.dirname(sourceFilePath);

  return css.replace(/url\(([^)]+)\)/g, (fullMatch, rawTarget) => {
    const normalizedTarget = String(rawTarget).trim().replace(/^['"]|['"]$/g, "");

    if (
      normalizedTarget.startsWith("data:") ||
      normalizedTarget.startsWith("http://") ||
      normalizedTarget.startsWith("https://") ||
      normalizedTarget.startsWith("file://")
    ) {
      return fullMatch;
    }

    const absolutePath = path.resolve(sourceDir, normalizedTarget);
    return `url("${pathToFileURL(absolutePath).toString()}")`;
  });
}

function getMimeTypeForCssAsset(filePath: string) {
  const extension = path.extname(filePath).toLowerCase();

  if (extension === ".woff2") {
    return "font/woff2";
  }

  if (extension === ".woff") {
    return "font/woff";
  }

  if (extension === ".ttf") {
    return "font/ttf";
  }

  if (extension === ".otf") {
    return "font/otf";
  }

  return "application/octet-stream";
}

function inlineCssFontUrls(css: string, sourceFilePath: string) {
  const sourceDir = path.dirname(sourceFilePath);

  return css.replace(/url\(([^)]+)\)/g, (fullMatch, rawTarget) => {
    const normalizedTarget = String(rawTarget).trim().replace(/^['"]|['"]$/g, "");

    if (
      normalizedTarget.startsWith("data:") ||
      normalizedTarget.startsWith("http://") ||
      normalizedTarget.startsWith("https://") ||
      normalizedTarget.startsWith("file://")
    ) {
      return fullMatch;
    }

    const absolutePath = path.resolve(sourceDir, normalizedTarget);
    const extension = path.extname(absolutePath).toLowerCase();

    if (![".woff2", ".woff", ".ttf", ".otf"].includes(extension)) {
      return fullMatch;
    }

    const mimeType = getMimeTypeForCssAsset(absolutePath);
    const data = fs.readFileSync(absolutePath).toString("base64");
    return `url("data:${mimeType};base64,${data}")`;
  });
}

const katexCssPath = resolvePackageAsset("katex", ["katex.min.css"]);
const rawKatexCss = readTextAsset(katexCssPath);
const katexCss = rewriteCssUrls(rawKatexCss, katexCssPath);
const katexCssInlineFonts = inlineCssFontUrls(rawKatexCss, katexCssPath);
const mermaidScript = readTextAsset(resolvePackageAsset("mermaid", ["mermaid.min.js"]));

export function buildCssVariables(stylePresetValues: StylePresetValues): string {
  const codePalette = getCodePalette(stylePresetValues.codeTheme);
  const tablePadding = stylePresetValues.tableCompact ? "8px 10px" : "12px 14px";
  const imageWidth =
    stylePresetValues.imageFit === "page-width"
      ? "100%"
      : stylePresetValues.imageFit === "natural"
        ? "auto"
        : `${stylePresetValues.imageMaxWidthPercent}%`;

  const dimensions =
    stylePresetValues.pageSize === "A4"
      ? stylePresetValues.orientation === "landscape"
        ? { width: "297mm", height: "210mm", pageRule: "A4 landscape" }
        : { width: "210mm", height: "297mm", pageRule: "A4 portrait" }
      : stylePresetValues.orientation === "landscape"
        ? { width: "279mm", height: "216mm", pageRule: "Letter landscape" }
        : { width: "216mm", height: "279mm", pageRule: "Letter portrait" };

  return `
:root {
  --page-width: ${dimensions.width};
  --page-height: ${dimensions.height};
  --content-max-width: calc(var(--page-width) - (var(--margin-size) * 2));
  --content-width: ${stylePresetValues.contentWidthPercent}%;
  --font-family-base: ${stylePresetValues.baseFontFamily};
  --font-size-base: ${stylePresetValues.baseFontSizePx}px;
  --line-height-base: ${stylePresetValues.lineHeight};
  --paragraph-spacing: ${stylePresetValues.paragraphSpacingEm}em;
  --heading-scale: ${stylePresetValues.headingScale};
  --margin-size: ${stylePresetValues.marginMm}mm;
  --code-font-size: ${stylePresetValues.codeFontSizePx}px;
  --code-bg: ${codePalette.background};
  --code-color: ${codePalette.color};
  --code-border: ${codePalette.border};
  --code-line-number: ${codePalette.lineNumber};
  --table-cell-padding: ${tablePadding};
  --image-width: ${imageWidth};
  --image-max-width: ${stylePresetValues.imageMaxWidthPercent}%;
  --paper-bg: #ffffff;
  --panel-bg: #f7f5f1;
  --panel-border: #ded7cb;
  --ink-1: #211d16;
  --ink-2: #5a5146;
  --accent: #c96a19;
  --preview-gap: 18px;
  --blockquote-break: ${getBreakBehavior(stylePresetValues.allowBlockquoteSplit)};
  --code-break: ${getBreakBehavior(stylePresetValues.allowCodeBlockSplit)};
  --table-break: ${getBreakBehavior(stylePresetValues.allowTableSplit)};
  --image-break: ${getBreakBehavior(stylePresetValues.allowImageSplit)};
}

@page {
  size: ${dimensions.pageRule};
  margin: ${stylePresetValues.marginMm}mm;
}
`;
}

export const baseDocumentCss = `
* {
  box-sizing: border-box;
}

html, body {
  margin: 0;
  padding: 0;
  background:
    radial-gradient(circle at top left, rgba(201, 106, 25, 0.12), transparent 20%),
    linear-gradient(180deg, #f3efe8 0%, #ece6dd 100%);
  color: var(--ink-1);
  font-family: var(--font-family-base);
}

body {
  padding: 16px 12px 24px;
}

.print-root {
  width: 100%;
}

.preview-root {
  width: 100%;
}

.preview-source {
  position: absolute;
  top: 0;
  left: -200vw;
  width: var(--content-max-width);
  max-width: var(--content-max-width);
  opacity: 0;
  pointer-events: none;
}

.preview-pages {
  display: grid;
  gap: var(--preview-gap);
  justify-content: center;
  justify-items: center;
  width: 100%;
  margin: 0 auto;
}

.preview-pages:empty::before {
  content: "正在生成分页预览...";
  display: grid;
  place-items: center;
  min-height: 320px;
  color: var(--ink-2);
  font-size: 14px;
}

.preview-page-shell {
  width: var(--page-width);
  max-width: 100%;
}

.preview-page {
  width: var(--page-width);
  min-height: var(--page-height);
  background: var(--paper-bg);
  box-shadow: 0 24px 60px rgba(40, 34, 24, 0.15);
  border-radius: 6px;
  overflow: hidden;
  padding: var(--margin-size);
}

.preview-document {
  width: min(var(--content-width), 100%);
  max-width: var(--content-max-width);
  min-height: calc(var(--page-height) - (var(--margin-size) * 2));
  margin: 0 auto;
}

.document {
  width: min(var(--content-width), 100%);
  max-width: var(--content-max-width);
  margin: 0 auto;
  font-size: var(--font-size-base);
  line-height: var(--line-height-base);
  overflow-wrap: break-word;
  word-break: break-word;
}

.document,
.document p,
.document li,
.document td,
.document th,
.document blockquote {
  unicode-bidi: plaintext;
}

.document .katex,
.document .katex * {
  word-break: normal !important;
  overflow-wrap: normal !important;
  text-transform: none !important;
  text-indent: 0 !important;
}

.document .math-inline-svg {
  display: inline-block;
  vertical-align: -0.18em;
  max-width: 100%;
  font-size: 1em;
  line-height: 1;
}

.document .math-inline-svg mjx-container {
  display: inline-block !important;
  font-size: 1em !important;
  line-height: 1 !important;
  max-width: 100%;
}

.document .math-inline-svg svg {
  display: block;
  height: 1em;
  width: auto;
  max-width: 100%;
}

.document .math-display-svg {
  display: block;
  max-width: 100%;
  margin-top: 0;
  margin-bottom: var(--paragraph-spacing);
  overflow-x: auto;
  overflow-y: hidden;
  text-align: center;
  padding: 0.15em 0;
  font-size: 1em;
  line-height: 1;
  -webkit-overflow-scrolling: touch;
}

.document .math-display-svg mjx-container {
  display: inline-block !important;
  font-size: 1em !important;
  line-height: 1 !important;
  max-width: 100%;
}

.document .math-display-svg svg {
  display: inline-block;
  max-width: 100%;
  height: auto;
  margin: 0 auto;
}

.document h1,
.document h2,
.document h3,
.document h4,
.document h5,
.document h6 {
  line-height: 1.2;
  letter-spacing: -0.03em;
  margin-top: 1.7em;
  margin-bottom: 0.7em;
  font-weight: 800;
  break-after: avoid-page;
  page-break-after: avoid;
}

.document h1 { font-size: calc(var(--font-size-base) * var(--heading-scale) * 1.95); }
.document h2 { font-size: calc(var(--font-size-base) * var(--heading-scale) * 1.62); }
.document h3 { font-size: calc(var(--font-size-base) * var(--heading-scale) * 1.34); }
.document h4 { font-size: calc(var(--font-size-base) * var(--heading-scale) * 1.18); }
.document h5,
.document h6 { font-size: calc(var(--font-size-base) * var(--heading-scale)); }

.document p,
.document ul,
.document ol,
.document blockquote,
.document pre,
.document table,
.document dl,
.document details,
.document .katex-display {
  margin-top: 0;
  margin-bottom: var(--paragraph-spacing);
}

.document p,
.document li,
.document blockquote,
.document td,
.document th,
.document a {
  overflow-wrap: anywhere;
  word-break: break-word;
}

.document .katex-display {
  overflow-x: auto;
  overflow-y: hidden;
  padding: 0.2em 0;
  -webkit-overflow-scrolling: touch;
}

.document .katex-display > .katex {
  white-space: nowrap;
}

body[data-render-mode="print"] .document .katex {
  font: inherit !important;
  white-space: normal !important;
}

body[data-render-mode="print"] .document .math-display-svg {
  overflow: visible;
}

.document a {
  color: #0f5cc0;
  text-decoration-thickness: 0.08em;
}

.document blockquote {
  padding: 1rem 1.15rem;
  margin-left: 0;
  border-left: 4px solid var(--accent);
  background: #f8f3eb;
  color: var(--ink-2);
  break-inside: var(--blockquote-break);
  page-break-inside: var(--blockquote-break);
}

.document hr {
  border: none;
  border-top: 1px solid #dbc9b0;
  margin: 2rem 0;
}

.document dl {
  display: grid;
  gap: 0.35rem;
}

.document dt {
  font-weight: 700;
}

.document dd {
  margin-left: 1.4rem;
}

.document input[type="checkbox"] {
  width: 16px;
  height: 16px;
  margin-right: 0.5rem;
  accent-color: var(--accent);
}

.document .task-list-item {
  list-style: none;
}

.document .task-list-item label {
  display: inline-flex;
  align-items: start;
}

.document .task-list-item input {
  pointer-events: none;
}

.document code {
  font-family: "Cascadia Code", "Fira Code", Consolas, monospace;
  font-size: var(--code-font-size);
}

.document pre {
  overflow: hidden;
  padding: 1rem 1.1rem;
  background: var(--code-bg);
  color: var(--code-color);
  border: 1px solid var(--code-border);
  border-radius: 6px;
  font-size: var(--code-font-size);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  word-break: break-word;
  break-inside: var(--code-break);
  page-break-inside: var(--code-break);
}

.document pre code {
  display: block;
  font-size: inherit;
  white-space: inherit;
  overflow-wrap: inherit;
  word-break: inherit;
}

.document :not(pre) > code {
  background: rgba(201, 106, 25, 0.1);
  padding: 0.1em 0.35em;
  border-radius: 4px;
  overflow-wrap: anywhere;
  word-break: break-word;
}

.document .hljs {
  background: transparent;
  color: inherit;
}

.document .hljs-comment,
.document .hljs-quote {
  color: #64748b;
  font-style: italic;
}

.document .hljs-keyword,
.document .hljs-selector-tag,
.document .hljs-built_in,
.document .hljs-name,
.document .hljs-tag {
  color: #b45309;
}

.document .hljs-string,
.document .hljs-attr,
.document .hljs-attribute,
.document .hljs-template-tag {
  color: #047857;
}

.document .hljs-number,
.document .hljs-literal,
.document .hljs-symbol,
.document .hljs-bullet {
  color: #7c3aed;
}

.document .hljs-title,
.document .hljs-section,
.document .hljs-function {
  color: #0f5cc0;
}

.document img,
.document .mermaid svg {
  display: block;
  width: var(--image-width);
  max-width: var(--image-max-width);
  margin: 1.2rem auto;
  height: auto;
  border-radius: 6px;
  break-inside: var(--image-break);
  page-break-inside: var(--image-break);
}

.document .mermaid-block,
.document .mermaid-fallback {
  margin: 1.2rem 0;
  padding: 0.75rem;
  border: 1px solid #e5ddd0;
  border-radius: 8px;
  background: #fcfaf6;
}

.document .mermaid {
  overflow: hidden;
}

.document .mermaid svg {
  width: 100% !important;
  max-width: 100% !important;
  height: auto !important;
}

.document .mermaid text,
.document .mermaid tspan,
.document .mermaid foreignObject {
  font-family: "Noto Sans SC", "Microsoft YaHei", "PingFang SC", sans-serif !important;
}

.document .mermaid-fallback code {
  white-space: pre-wrap;
  word-break: break-word;
}

.document table {
  width: 100%;
  border-collapse: collapse;
  font-size: calc(var(--font-size-base) * 0.96);
  table-layout: fixed;
  break-inside: var(--table-break);
  page-break-inside: var(--table-break);
}

.document thead {
  display: table-header-group;
}

.document tfoot {
  display: table-footer-group;
}

.document tr,
.document th,
.document td {
  break-inside: avoid;
  page-break-inside: avoid;
}

.document th,
.document td {
  border: 1px solid #d6ccbd;
  padding: var(--table-cell-padding);
  text-align: left;
  vertical-align: top;
}

.document thead th {
  background: #f5ede1;
}

.document details {
  border: 1px solid #e6dccd;
  border-radius: 8px;
  padding: 0.85rem 1rem;
  background: #fbf8f2;
}

.document summary {
  cursor: default;
  font-weight: 700;
  margin-bottom: 0.75rem;
}

.document mark {
  background: #fff2b2;
  padding: 0 0.15em;
}

.document .page-break-marker {
  break-before: page;
  page-break-before: always;
  height: 0;
}

.document .footnotes {
  margin-top: 2.5rem;
  padding-top: 1rem;
  border-top: 1px solid #dbc9b0;
  font-size: calc(var(--font-size-base) * 0.92);
}

.document .footnote-ref,
.document .footnote-backref {
  text-decoration: none;
}

.asset-warning-list {
  margin: 0 auto 18px;
  width: 100%;
  max-width: var(--content-max-width);
  border: 1px solid #efc48b;
  background: #fff5e7;
  color: #7a4615;
  border-radius: 6px;
  padding: 14px 16px;
  box-shadow: 0 12px 28px rgba(115, 79, 25, 0.08);
}

.asset-warning-list h3 {
  margin: 0 0 10px;
  font-size: 15px;
}

.asset-warning-list ul {
  margin: 0;
  padding-left: 18px;
}

@media print {
  html, body {
    background: #ffffff;
  }

  body {
    padding: 0;
  }

  .preview-source,
  .preview-pages {
    display: none !important;
  }

  .document,
  .asset-warning-list {
    max-width: none;
  }

  .asset-warning-list {
    break-inside: avoid;
    page-break-inside: avoid;
    box-shadow: none;
  }
}
`;

function buildSharedRuntimeScript() {
  return `
${mermaidScript}

function decodeHtmlAttribute(value) {
  const textarea = document.createElement("textarea");
  textarea.innerHTML = value;
  return textarea.value;
}

async function waitForImages(root) {
  const images = Array.from((root || document).querySelectorAll("img"));
  await Promise.all(
    images.map((img) => {
      if (img.complete) {
        return Promise.resolve();
      }

      return new Promise((resolve) => {
        const done = () => resolve(true);
        img.addEventListener("load", done, { once: true });
        img.addEventListener("error", done, { once: true });
        setTimeout(done, 3000);
      });
    })
  );
}

async function renderMermaidBlocks(root) {
  if (!window.mermaid) {
    return;
  }

  const baseFontFamily =
    getComputedStyle(document.documentElement).getPropertyValue("--font-family-base").trim() ||
    "Noto Sans SC, Microsoft YaHei, PingFang SC, sans-serif";

  window.mermaid.initialize({
    startOnLoad: false,
    securityLevel: "loose",
    theme: "base",
    fontFamily: baseFontFamily,
    flowchart: {
      htmlLabels: true,
      useMaxWidth: true,
      curve: "basis"
    },
    sequence: {
      useMaxWidth: true,
      wrap: true
    },
    gantt: {
      useMaxWidth: true
    },
    themeVariables: {
      primaryColor: "#f5ede1",
      primaryTextColor: "#211d16",
      primaryBorderColor: "#b97a37",
      lineColor: "#8b5d2f",
      secondaryColor: "#fbf6ee",
      tertiaryColor: "#fffdf9",
      fontFamily: baseFontFamily
    }
  });

  const blocks = Array.from((root || document).querySelectorAll(".mermaid-block"));
  for (const [index, block] of blocks.entries()) {
    const source = decodeHtmlAttribute(block.getAttribute("data-mermaid-source") || "");

    if (!source.trim()) {
      continue;
    }

    try {
      const renderResult = await window.mermaid.render("mermaid-diagram-" + index + "-" + Date.now(), source);
      block.innerHTML = '<div class="mermaid">' + renderResult.svg + "</div>";
    } catch (error) {
      const pre = document.createElement("pre");
      pre.className = "mermaid-fallback";
      const code = document.createElement("code");
      code.textContent = source;
      pre.appendChild(code);
      block.replaceWith(pre);
    }
  }
}
`;
}

function buildPreviewRuntimeScript() {
  return `
${buildSharedRuntimeScript()}

window.__PDF_GENERATOR_READY__ = false;

function fitPreviewScale() {
  const pages = document.querySelector(".preview-pages");
  const firstPage = document.querySelector(".preview-page-shell");
  if (!pages || !firstPage) {
    return;
  }

  const viewportWidth = document.documentElement.clientWidth;
  const pageWidth = firstPage.getBoundingClientRect().width;
  if (!viewportWidth || !pageWidth) {
    return;
  }

  const available = Math.max(viewportWidth - 24, 320);
  const scale = Math.max(0.72, Math.min(1.18, available / pageWidth));
  pages.style.zoom = String(scale);
}

function createPreviewPage() {
  const shell = document.createElement("section");
  shell.className = "preview-page-shell";

  const page = document.createElement("article");
  page.className = "preview-page";

  const documentNode = document.createElement("section");
  documentNode.className = "document preview-document";

  page.appendChild(documentNode);
  shell.appendChild(page);

  return { shell, documentNode };
}

function paginatePreview() {
  const sourceDocument = document.querySelector(".preview-source .document");
  const target = document.querySelector(".preview-pages");
  if (!sourceDocument || !target) {
    return;
  }

  target.innerHTML = "";
  const nodes = Array.from(sourceDocument.children);

  if (nodes.length === 0) {
    return;
  }

  let page = createPreviewPage();
  target.appendChild(page.shell);

  for (const node of nodes) {
    const clone = node.cloneNode(true);
    page.documentNode.appendChild(clone);

    if (page.documentNode.scrollHeight > page.documentNode.clientHeight + 1) {
      page.documentNode.removeChild(clone);

      if (page.documentNode.children.length === 0) {
        page.documentNode.appendChild(clone);
        continue;
      }

      page = createPreviewPage();
      target.appendChild(page.shell);
      page.documentNode.appendChild(clone);
    }
  }

  fitPreviewScale();
}

async function bootstrapPreview() {
  try {
    const source = document.querySelector(".preview-source");
    await waitForImages(source);
    await renderMermaidBlocks(source);
    await waitForImages(source);

    if (document.fonts && document.fonts.ready) {
      await document.fonts.ready;
    }

    paginatePreview();
  } finally {
    window.__PDF_GENERATOR_READY__ = true;
    document.body.setAttribute("data-render-ready", "true");
  }
}

window.addEventListener("load", () => {
  bootstrapPreview().catch((error) => {
    console.error(error);
    window.__PDF_GENERATOR_READY__ = true;
    document.body.setAttribute("data-render-ready", "true");
  });
});

window.addEventListener("resize", () => {
  fitPreviewScale();
});
`;
}

function buildPrintRuntimeScript() {
  return `
${buildSharedRuntimeScript()}

window.__PDF_GENERATOR_READY__ = false;

async function bootstrapPrint() {
  try {
    await waitForImages(document);
    await renderMermaidBlocks(document);
    await waitForImages(document);

    if (document.fonts && document.fonts.ready) {
      await document.fonts.ready;
    }
  } finally {
    window.__PDF_GENERATOR_READY__ = true;
    document.body.setAttribute("data-render-ready", "true");
  }
}

window.addEventListener("load", () => {
  bootstrapPrint().catch((error) => {
    console.error(error);
    window.__PDF_GENERATOR_READY__ = true;
    document.body.setAttribute("data-render-ready", "true");
  });
});
`;
}

export function buildDocumentHtml(
  previewRender: { resolvedHtml: string; assetWarnings: AssetWarning[] },
  stylePresetValues: StylePresetValues,
  customCss: string,
  mode: RenderMode = "preview"
): string {
  const warningsMarkup =
    previewRender.assetWarnings.length > 0
      ? `<section class="asset-warning-list">
          <h3>以下本地资源未找到，预览和导出会继续进行</h3>
          <ul>
            ${previewRender.assetWarnings
              .map(
                (warning) =>
                  `<li><strong>${escapeHtml(warning.originalSrc)}</strong> -> ${escapeHtml(warning.resolvedPath)}</li>`
              )
              .join("")}
          </ul>
        </section>`
      : "";

  const contentMarkup =
    mode === "preview"
      ? `<main class="preview-root">
          <section class="preview-source">
            ${warningsMarkup}
            <section class="document">
              ${previewRender.resolvedHtml}
            </section>
          </section>
          <section class="preview-pages"></section>
        </main>`
      : `<main class="print-root">
          ${warningsMarkup}
          <section class="document">
            ${previewRender.resolvedHtml}
          </section>
        </main>`;

  const runtimeScript =
    mode === "preview"
      ? `<script>${buildPreviewRuntimeScript()}</script>`
      : `<script>${buildPrintRuntimeScript()}</script>`;

  return `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <style>
      ${buildCssVariables(stylePresetValues)}
      ${mode === "print" ? katexCssInlineFonts : katexCss}
      ${baseDocumentCss}
      ${customCss}
    </style>
  </head>
  <body data-orientation="${stylePresetValues.orientation}" data-code-theme="${stylePresetValues.codeTheme}" data-render-mode="${mode}">
    ${contentMarkup}
    ${runtimeScript}
  </body>
</html>`;
}

function escapeHtml(input: string) {
  return input
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("\"", "&quot;");
}
