import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { load } from "cheerio";
import MarkdownIt from "markdown-it";
import type { AssetWarning } from "../../shared/types";

const markdown = new MarkdownIt({
  html: true,
  breaks: false,
  linkify: true,
  typographer: true
});

const WINDOWS_ABSOLUTE_PATH = /^[a-zA-Z]:[\\/]/;
const WINDOWS_ENCODED_ABSOLUTE_PATH = /^[a-zA-Z]:(%5C|%2F)/i;
const FILE_PROTOCOL = /^file:\/\//i;
const NETWORK_PROTOCOL = /^(https?:)?\/\//i;
const DATA_PROTOCOL = /^data:/i;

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

  return false;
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
      candidatePath = new URL(normalizedSource).pathname;
      if (/^\/[A-Za-z]:/.test(candidatePath)) {
        candidatePath = candidatePath.slice(1);
      }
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
      message: "找不到本地图片文件。"
    }
  };
}

export function renderMarkdown(markdownRaw: string, markdownFilePath: string | null): {
  resolvedHtml: string;
  assetWarnings: AssetWarning[];
} {
  const rendered = markdown.render(markdownRaw);
  const $ = load(rendered);
  const assetWarnings: AssetWarning[] = [];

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

  return {
    resolvedHtml: $.html(),
    assetWarnings
  };
}
