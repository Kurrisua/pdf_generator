import type { AssetWarning, StylePresetValues } from "../../shared/types";

function getCodePalette(codeTheme: StylePresetValues["codeTheme"]) {
  if (codeTheme === "dark") {
    return {
      background: "#0f172a",
      color: "#e2e8f0",
      border: "#1e293b"
    };
  }

  return {
    background: "#f8fafc",
    color: "#1e293b",
    border: "#dbe3ef"
  };
}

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
  --page-min-height: ${dimensions.height};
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
  --table-cell-padding: ${tablePadding};
  --image-width: ${imageWidth};
  --image-max-width: ${stylePresetValues.imageMaxWidthPercent}%;
  --paper-bg: #ffffff;
  --panel-bg: #f7f5f1;
  --panel-border: #ded7cb;
  --ink-1: #211d16;
  --ink-2: #5a5146;
  --accent: #c96a19;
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
  padding: 32px 24px;
}

.page-shell {
  max-width: calc(var(--page-width) + 80px);
  margin: 0 auto;
}

.page {
  width: var(--page-width);
  min-height: calc(var(--page-min-height) - (var(--margin-size) * 2));
  margin: 0 auto;
  background: var(--paper-bg);
  box-shadow: 0 24px 60px rgba(40, 34, 24, 0.15);
  border-radius: 6px;
  padding: calc(var(--margin-size) * 1.1) var(--margin-size);
}

.document {
  width: var(--content-width);
  margin: 0 auto;
  font-size: var(--font-size-base);
  line-height: var(--line-height-base);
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
.document table {
  margin-top: 0;
  margin-bottom: var(--paragraph-spacing);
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
}

.document code {
  font-family: "Cascadia Code", "Fira Code", Consolas, monospace;
  font-size: var(--code-font-size);
}

.document pre {
  overflow: auto;
  padding: 1rem 1.1rem;
  background: var(--code-bg);
  color: var(--code-color);
  border: 1px solid var(--code-border);
  border-radius: 6px;
}

.document pre code {
  font-size: inherit;
}

.document :not(pre) > code {
  background: rgba(201, 106, 25, 0.1);
  padding: 0.1em 0.35em;
  border-radius: 4px;
}

.document img {
  display: block;
  width: var(--image-width);
  max-width: var(--image-max-width);
  margin: 1.2rem auto;
  height: auto;
  border-radius: 6px;
}

.document table {
  width: 100%;
  border-collapse: collapse;
  font-size: calc(var(--font-size-base) * 0.96);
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

.document hr {
  border: none;
  border-top: 1px solid #dbc9b0;
  margin: 2rem 0;
}

.asset-warning-list {
  margin: 0 auto 18px;
  width: var(--page-width);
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

  .page-shell {
    max-width: none;
  }

  .page {
    width: auto;
    min-height: auto;
    box-shadow: none;
    border-radius: 0;
    padding: 0;
  }

  .asset-warning-list {
    page-break-inside: avoid;
    box-shadow: none;
  }
}
`;

export function buildDocumentHtml(
  previewRender: { resolvedHtml: string; assetWarnings: AssetWarning[] },
  stylePresetValues: StylePresetValues,
  customCss: string
): string {
  const warningsMarkup =
    previewRender.assetWarnings.length > 0
      ? `<section class="asset-warning-list">
          <h3>以下本地资源未找到，导出仍会继续</h3>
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

  return `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <style>
      ${buildCssVariables(stylePresetValues)}
      ${baseDocumentCss}
      ${customCss}
    </style>
  </head>
  <body data-orientation="${stylePresetValues.orientation}">
    <div class="page-shell">
      ${warningsMarkup}
      <article class="page">
        <section class="document">
          ${previewRender.resolvedHtml}
        </section>
      </article>
    </div>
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
