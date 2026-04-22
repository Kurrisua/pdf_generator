import { contextBridge, ipcRenderer, webUtils } from "electron";
import type { OpenDocumentResult, PdfExportRequest, PreviewRenderRequest, StyleFilePayload } from "../shared/types";

const api = {
  openDocument: () => ipcRenderer.invoke("document:open") as Promise<OpenDocumentResult>,
  reloadDocument: (filePath: string) => ipcRenderer.invoke("document:reload", filePath) as Promise<OpenDocumentResult>,
  saveDocument: (payload: { markdownRaw: string; filePath: string | null }) =>
    ipcRenderer.invoke("document:save", payload),
  renderPreview: (request: PreviewRenderRequest) => ipcRenderer.invoke("preview:render", request),
  exportPdf: (request: PdfExportRequest) => ipcRenderer.invoke("pdf:export", request),
  importStyle: () => ipcRenderer.invoke("style:import"),
  exportStyle: (payload: StyleFilePayload) => ipcRenderer.invoke("style:export", payload),
  getPathForFile: (file: File) => webUtils.getPathForFile(file)
};

contextBridge.exposeInMainWorld("pdfGenerator", api);

export type DesktopApi = typeof api;
