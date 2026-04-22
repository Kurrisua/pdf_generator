import type { PdfOptions, StylePresetValues } from "./types";

export const defaultStylePresetValues: StylePresetValues = {
  pageSize: "A4",
  orientation: "portrait",
  marginMm: 18,
  contentWidthPercent: 92,
  baseFontFamily: "\"Noto Sans SC\", \"Microsoft YaHei\", \"PingFang SC\", sans-serif",
  baseFontSizePx: 16,
  lineHeight: 1.8,
  paragraphSpacingEm: 1,
  headingScale: 1.16,
  codeFontSizePx: 14,
  codeTheme: "light",
  tableCompact: false,
  imageFit: "content-width",
  imageMaxWidthPercent: 100,
  allowCodeBlockSplit: true,
  allowTableSplit: true,
  allowBlockquoteSplit: true,
  allowImageSplit: false,
  headerEnabled: false,
  footerEnabled: true,
  headerText: "实验报告",
  footerText: "第 <span class=\"pageNumber\"></span> / <span class=\"totalPages\"></span> 页",
  printBackground: true
};

export const defaultPdfOptions: PdfOptions = {
  pageSize: "A4",
  orientation: "portrait",
  marginMm: 18,
  printBackground: true,
  headerEnabled: false,
  footerEnabled: true,
  headerText: "实验报告",
  footerText: "第 <span class=\"pageNumber\"></span> / <span class=\"totalPages\"></span> 页"
};

export const defaultCustomCss = `/* 在这里输入高级 CSS，覆盖左侧控件生成的样式。 */
/* 示例：blockquote {
  border-left-color: #f97316;
}
*/`;
