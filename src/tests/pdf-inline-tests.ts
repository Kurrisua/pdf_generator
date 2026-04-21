import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { inlineLocalImagesForPdf } from "../main/services/pdf";

export async function runPdfInlineTests() {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "mdpdf-inline-"));
  const imagePath = path.join(tempRoot, "inline.png");
  fs.writeFileSync(imagePath, Buffer.from([0x89, 0x50, 0x4e, 0x47]));

  const html = `<html><body><img src="file:///${imagePath.replaceAll("\\", "/")}" /></body></html>`;
  const result = await inlineLocalImagesForPdf(html);

  assert.match(result, /data:image\/png;base64,/);
}
