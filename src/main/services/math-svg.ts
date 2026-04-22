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

export function renderMathSvg(texSource: string, displayMode: boolean) {
  try {
    const node = documentRenderer.convert(texSource, {
      display: displayMode
    });

    return adaptor.outerHTML(node);
  } catch {
    return null;
  }
}
