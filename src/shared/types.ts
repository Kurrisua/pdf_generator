export type PageSize = "A4" | "Letter";
export type Orientation = "portrait" | "landscape";
export type ImageFit = "content-width" | "natural" | "page-width";

export interface StylePresetValues {
  pageSize: PageSize;
  orientation: Orientation;
  marginMm: number;
  contentWidthPercent: number;
  baseFontFamily: string;
  baseFontSizePx: number;
  lineHeight: number;
  paragraphSpacingEm: number;
  headingScale: number;
  codeFontSizePx: number;
  codeTheme: "light" | "dark";
  tableCompact: boolean;
  imageFit: ImageFit;
  imageMaxWidthPercent: number;
  allowCodeBlockSplit: boolean;
  allowTableSplit: boolean;
  allowBlockquoteSplit: boolean;
  allowImageSplit: boolean;
  headerEnabled: boolean;
  footerEnabled: boolean;
  headerText: string;
  footerText: string;
  printBackground: boolean;
}

export interface PdfOptions {
  pageSize: PageSize;
  orientation: Orientation;
  marginMm: number;
  printBackground: boolean;
  headerEnabled: boolean;
  footerEnabled: boolean;
  headerText: string;
  footerText: string;
}

export interface AssetWarning {
  originalSrc: string;
  resolvedPath: string;
  message: string;
}

export interface OpenDocumentResult {
  filePath: string | null;
  baseDir: string | null;
  markdownRaw: string;
}

export interface PreviewRenderRequest {
  markdownRaw: string;
  markdownFilePath: string | null;
  stylePresetValues: StylePresetValues;
  customCss: string;
}

export interface PreviewRenderResult {
  resolvedHtml: string;
  documentHtml: string;
  assetWarnings: AssetWarning[];
}

export interface PdfExportRequest extends PreviewRenderRequest {
  pdfOptions: PdfOptions;
  suggestedFileName?: string;
}

export interface StyleProfile {
  stylePresetValues: StylePresetValues;
  customCss: string;
}

export interface StyleFilePayload extends StyleProfile {
  version: 1;
}

export interface AppState extends StyleProfile {
  markdownFilePath: string | null;
  markdownBaseDir: string | null;
  markdownRaw: string;
  resolvedHtml: string;
  pdfOptions: PdfOptions;
  assetWarnings: AssetWarning[];
}
