import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { renderMarkdown, resolveAssetSource } from "../main/services/markdown";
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

Promise.resolve(runPdfInlineTests())
  .then(() => {
    console.log("PASS local file images are inlined for PDF export");
    console.log("All tests passed.");
  })
  .catch((error) => {
    console.error("FAIL local file images are inlined for PDF export");
    throw error;
  });
