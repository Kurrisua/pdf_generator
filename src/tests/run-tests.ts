import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { renderMarkdown, resolveAssetSource } from "../main/services/markdown";
import { buildDocumentHtml } from "../main/services/styles";
import { defaultStylePresetValues } from "../shared/defaults";
import { runPdfInlineTests } from "./pdf-inline-tests";

function test(name: string, fn: () => void) {
  try {
    fn();
    console.log(`PASS ${name}`);
  } catch (error) {
    console.error(`FAIL ${name}`);
    throw error;
  }
}

test("relative image paths become file URLs", () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "mdpdf-"));
  const docsDir = path.join(tempRoot, "docs");
  const imagesDir = path.join(docsDir, "images");
  fs.mkdirSync(imagesDir, { recursive: true });
  const markdownPath = path.join(docsDir, "guide.md");
  const imagePath = path.join(imagesDir, "cover.png");
  fs.writeFileSync(markdownPath, "# title");
  fs.writeFileSync(imagePath, "stub");

  const result = resolveAssetSource("./images/cover.png", markdownPath);

  assert.match(result.resolvedSrc, /^file:\/\//);
  assert.equal(result.warning, undefined);
});

test("missing local images return warnings instead of crashing", () => {
  const markdownPath = path.join("C:\\", "docs", "guide.md");
  const result = resolveAssetSource("./images/missing.png", markdownPath);

  assert.equal(result.resolvedSrc, "./images/missing.png");
  assert.equal(result.warning?.originalSrc, "./images/missing.png");
});

test("url-encoded windows absolute image paths are restored to local files", () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "mdpdf-"));
  const imagePath = path.join(tempRoot, "encoded image.png");
  fs.writeFileSync(imagePath, "stub");

  const encodedPath = imagePath.replaceAll("\\", "%5C").replace(" ", "%20");
  const result = resolveAssetSource(encodedPath, null);

  assert.match(result.resolvedSrc, /^file:\/\//);
  assert.equal(result.warning, undefined);
});

test("markdown and inline html images are both rewritten", () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "mdpdf-"));
  const markdownPath = path.join(tempRoot, "note.md");
  const localImagePath = path.join(tempRoot, "photo.png");
  fs.writeFileSync(markdownPath, "# note");
  fs.writeFileSync(localImagePath, "stub");

  const rendered = renderMarkdown(
    `![from markdown](./photo.png)\n\n<img src="./photo.png" alt="html image" />`,
    markdownPath
  );

  assert.match(rendered.resolvedHtml, /file:\/\//);
  assert.equal(rendered.assetWarnings.length, 0);
});

test("windows absolute markdown image paths are rewritten before markdown parsing", () => {
  const rendered = renderMarkdown(
    "![shot](C:\\Users\\张祖浩\\Pictures\\Screenshots\\屏幕截图 2025-12-01 203521.png)",
    null
  );

  assert.match(rendered.resolvedHtml, /<img[^>]+src="file:\/\//);
});

test("angle-bracketed windows absolute markdown image paths are rewritten", () => {
  const rendered = renderMarkdown(
    "![shot](<C:\\Users\\张祖浩\\Pictures\\Screenshots\\figure (1).png>)",
    null
  );

  assert.match(rendered.resolvedHtml, /<img[^>]+src="file:\/\//);
});

test("reference-style windows absolute image definitions are rewritten", () => {
  const rendered = renderMarkdown(
    "![shot][cover]\n\n[cover]: <C:\\Users\\张祖浩\\Pictures\\Screenshots\\cover image.png>",
    null
  );

  assert.match(rendered.resolvedHtml, /<img[^>]+src="file:\/\//);
});

test("non-image windows absolute paths are not misclassified as markdown images", () => {
  const rendered = renderMarkdown(
    "![doc](C:\\Users\\张祖浩\\Desktop\\notes.txt)",
    null
  );

  assert.doesNotMatch(rendered.resolvedHtml, /<img[^>]+src="file:\/\//);
});

test("file protocol image URLs do not produce false missing-resource warnings", () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "mdpdf-"));
  const imagePath = path.join(tempRoot, "cover image.png");
  fs.writeFileSync(imagePath, "stub");

  const rendered = renderMarkdown(`<img src="${pathToFileURL(imagePath).toString()}" alt="cover" />`, null);

  assert.equal(rendered.assetWarnings.length, 0);
  assert.match(rendered.resolvedHtml, /file:\/\//);
});

test("markdown file protocol image syntax is rewritten before markdown parsing", () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "mdpdf-"));
  const imagePath = path.join(tempRoot, "obsidian export.png");
  fs.writeFileSync(imagePath, "stub");

  const rendered = renderMarkdown(
    `![shot](${pathToFileURL(imagePath).toString()}?lastModify=1776781226)`,
    null
  );

  assert.match(rendered.resolvedHtml, /<img[^>]+src="file:\/\//);
  assert.equal(rendered.assetWarnings.length, 0);
});

test("obsidian image embeds are rewritten for relative images", () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "mdpdf-"));
  const markdownPath = path.join(tempRoot, "vault-note.md");
  const imagePath = path.join(tempRoot, "diagram.png");
  fs.writeFileSync(markdownPath, "# note");
  fs.writeFileSync(imagePath, "stub");

  const rendered = renderMarkdown("![[diagram.png|320]]", markdownPath);

  assert.match(rendered.resolvedHtml, /<img[^>]+width="320"/);
  assert.match(rendered.resolvedHtml, /file:\/\//);
  assert.equal(rendered.assetWarnings.length, 0);
});

test("flattened obsidian code sections are restored into code fences", () => {
  const markdownPath = path.join("C:\\", "vault", "note.md");
  const rendered = renderMarkdown(
    [
      "## 4.3 Python",
      "",
      "from dataclasses import dataclass  ",
      "from typing import List  ",
      "鈥?",
      "@dataclass  ",
      "class User:  ",
      "聽聽id: int  ",
      "聽聽name: str"
    ].join("\n"),
    markdownPath
  );

  assert.match(rendered.resolvedHtml, /<pre class="hljs language-python">/);
  assert.match(rendered.resolvedHtml, /dataclasses/);
  assert.doesNotMatch(rendered.resolvedHtml, /<p>from dataclasses/);
});

test("flattened display math row separators are repaired", () => {
  const rendered = renderMarkdown(
    [
      "$$",
      "A = \\begin{bmatrix} 1 & 2 & 3 \\ 4 & 5 & 6 \\ 7 & 8 & 9 \\end{bmatrix}",
      "$$"
    ].join("\n"),
    null
  );

  assert.match(rendered.resolvedHtml, /math-display-svg/);
  assert.match(rendered.resolvedHtml, /data-tex-source="A = \\begin\{bmatrix\} 1 &amp; 2 &amp; 3 \\\\/);
});

test("explicit fenced code blocks are preserved as a single block", () => {
  const rendered = renderMarkdown(
    [
      "## Code",
      "",
      "```verilog",
      "module regfile(",
      "    input clk,",
      "",
      "    input [31:0] wdata",
      ");",
      "",
      "always @(posedge clk) begin",
      "    rf[31] <= add_result;",
      "end",
      "```"
    ].join("\n"),
    null
  );

  const preMatches = rendered.resolvedHtml.match(/<pre\b/g) ?? [];
  assert.equal(preMatches.length, 1);
  assert.match(rendered.resolvedHtml, /class="hljs language-verilog"/);
  assert.match(rendered.resolvedHtml, /rf\[\s*<span class="hljs-number">31<\/span>\s*\]/);
});

test("extended markdown features render into expected HTML hooks", () => {
  const rendered = renderMarkdown(
    [
      "# Heading",
      "",
      "- [x] done",
      "",
      "Term",
      ": Definition",
      "",
      "$E = mc^2$",
      "",
      "```mermaid",
      "flowchart TD",
      "  A --> B",
      "```",
      "",
      "<!-- pagebreak -->",
      "",
      "<details><summary>More</summary><p>Body</p></details>"
    ].join("\n"),
    null
  );

  assert.match(rendered.resolvedHtml, /id="heading"/);
  assert.match(rendered.resolvedHtml, /task-list-item/);
  assert.match(rendered.resolvedHtml, /<dl>/);
  assert.match(rendered.resolvedHtml, /math-inline-svg/);
  assert.match(rendered.resolvedHtml, /class="mermaid-block"/);
  assert.match(rendered.resolvedHtml, /class="page-break-marker"/);
  assert.match(rendered.resolvedHtml, /<details open="open">/);
});

test("inline and display formulas are converted to SVG markup", () => {
  const rendered = renderMarkdown(
    ["Euler: $e^{i\\pi}+1=0$", "", "$$", "\\int_a^b f(x)\\,dx", "$$"].join("\n"),
    null
  );

  assert.match(rendered.resolvedHtml, /math-inline-svg/);
  assert.match(rendered.resolvedHtml, /math-display-svg/);
  assert.match(rendered.resolvedHtml, /<svg[^>]+xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.doesNotMatch(rendered.resolvedHtml, /class="katex"/);
});

test("display formulas with text and repeated operators render directly through MathJax", () => {
  const rendered = renderMarkdown(
    [
      "$$",
      "P_5 \\oplus P_7 \\oplus P_8 \\oplus U_{4,6} \\oplus U_{4,8} \\oplus U_{4,14} \\oplus U_{4,16} = \\text{常量}",
      "$$"
    ].join("\n"),
    null
  );

  assert.match(rendered.resolvedHtml, /math-display-svg/);
  assert.match(rendered.resolvedHtml, /data-tex-source="P_5 \\oplus P_7/);
  assert.doesNotMatch(rendered.resolvedHtml, /math-display-fallback/);
});

test("invalid formulas degrade to readable source instead of disappearing", () => {
  const rendered = renderMarkdown(["$$", "\\notARealCommand{", "$$"].join("\n"), null);

  assert.match(rendered.resolvedHtml, /math-display-fallback/);
  assert.match(rendered.resolvedHtml, /\\notARealCommand/);
});

test("print html keeps svg math output intact", () => {
  const rendered = renderMarkdown("Euler: $e^{i\\pi}+1=0$", null);
  const documentHtml = buildDocumentHtml(rendered, defaultStylePresetValues, "", "print");

  assert.match(documentHtml, /data-render-mode="print"/);
  assert.match(documentHtml, /math-inline-svg/);
  assert.match(documentHtml, /<svg[^>]+xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
});

Promise.resolve(runPdfInlineTests())
  .then(() => {
    console.log("PASS local file images are inlined for PDF export");
    console.log("All tests passed.");
  })
  .catch((error) => {
    console.error("FAIL local file images are inlined for PDF export");
    throw error;
  });
