import { liteAdaptor } from "mathjax-full/js/adaptors/liteAdaptor.js";
import { RegisterHTMLHandler } from "mathjax-full/js/handlers/html.js";
import { AllPackages } from "mathjax-full/js/input/tex/AllPackages.js";
import { TeX } from "mathjax-full/js/input/tex.js";
import { mathjax } from "mathjax-full/js/mathjax.js";
import { SVG } from "mathjax-full/js/output/svg.js";

const adaptor = liteAdaptor();
RegisterHTMLHandler(adaptor);

const input = new TeX({
  packages: AllPackages
});

const output = new SVG({
  fontCache: "none"
});

const documentRenderer = mathjax.document("", {
  InputJax: input,
  OutputJax: output
});

const mathSvgCache = new Map<string, string | null>();
const MAX_CACHE_ENTRIES = 500;

export function renderMathSvg(texSource: string, displayMode: boolean) {
  const cacheKey = `${displayMode ? "display" : "inline"}:${texSource}`;
  if (mathSvgCache.has(cacheKey)) {
    return mathSvgCache.get(cacheKey) ?? null;
  }

  try {
    const node = documentRenderer.convert(texSource, {
      display: displayMode
    });

    const svgMarkup = adaptor.outerHTML(node);
    if (svgMarkup.includes("data-mjx-error") || svgMarkup.includes("data-mml-node=\"merror\"")) {
      rememberMathSvg(cacheKey, null);
      return null;
    }

    rememberMathSvg(cacheKey, svgMarkup);
    return svgMarkup;
  } catch {
    rememberMathSvg(cacheKey, null);
    return null;
  }
}

function rememberMathSvg(cacheKey: string, svgMarkup: string | null) {
  if (mathSvgCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = mathSvgCache.keys().next().value;
    if (oldestKey) {
      mathSvgCache.delete(oldestKey);
    }
  }

  mathSvgCache.set(cacheKey, svgMarkup);
}
