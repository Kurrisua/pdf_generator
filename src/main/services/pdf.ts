import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { load } from "cheerio";

const mimeByExtension: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".bmp": "image/bmp",
  ".svg": "image/svg+xml"
};

function getMimeType(filePath: string) {
  return mimeByExtension[path.extname(filePath).toLowerCase()] ?? "application/octet-stream";
}

export async function inlineLocalImagesForPdf(documentHtml: string): Promise<string> {
  const $ = load(documentHtml);

  const imageTasks = $("img")
    .toArray()
    .map(async (element) => {
      const src = $(element).attr("src");
      if (!src || !src.startsWith("file://")) {
        return;
      }

      try {
        const filePath = fileURLToPath(src);
        const fileBuffer = await fs.readFile(filePath);
        const mimeType = getMimeType(filePath);
        const dataUrl = `data:${mimeType};base64,${fileBuffer.toString("base64")}`;
        $(element).attr("src", dataUrl);
      } catch {
        // Keep the original src so the warning state remains visible in exported HTML.
      }
    });

  await Promise.all(imageTasks);
  return $.html();
}
