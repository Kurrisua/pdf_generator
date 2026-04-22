import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { app, BrowserWindow, dialog, ipcMain } from "electron";
import { defaultStylePresetValues } from "../shared/defaults";
import type {
  OpenDocumentResult,
  PdfExportRequest,
  PreviewRenderRequest,
  PreviewRenderResult,
  StyleFilePayload
} from "../shared/types";
import { renderMarkdown } from "./services/markdown";
import { inlineLocalImagesForPdf } from "./services/pdf";
import { buildDocumentHtml } from "./services/styles";

const isDev = !app.isPackaged;

async function createWindow() {
  const rendererHtmlPath = path.join(app.getAppPath(), "renderer-dist/index.html");
  const mainWindow = new BrowserWindow({
    width: 1560,
    height: 980,
    minWidth: 1260,
    minHeight: 760,
    backgroundColor: "#ede7dc",
    webPreferences: {
      preload: path.join(__dirname, "../preload/preload.js"),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  if (isDev && process.env.VITE_DEV_SERVER_URL) {
    await mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
    mainWindow.webContents.openDevTools({ mode: "detach" });
  } else {
    await mainWindow.loadFile(rendererHtmlPath);
  }
}

function toOpenDocumentResult(filePath: string, markdownRaw: string): OpenDocumentResult {
  return {
    filePath,
    baseDir: path.dirname(filePath),
    markdownRaw
  };
}

async function readMarkdown(filePath: string): Promise<OpenDocumentResult> {
  const markdownRaw = await fs.readFile(filePath, "utf8");
  return toOpenDocumentResult(filePath, markdownRaw);
}

async function saveMarkdown(markdownRaw: string, currentFilePath: string | null) {
  let targetPath = currentFilePath;

  if (!targetPath) {
    const saveResult = await dialog.showSaveDialog({
      title: "保存 Markdown 文件",
      defaultPath: "document.md",
      filters: [{ name: "Markdown", extensions: ["md", "markdown"] }]
    });

    if (saveResult.canceled || !saveResult.filePath) {
      return {
        canceled: true,
        filePath: null
      };
    }

    targetPath = saveResult.filePath;
  }

  await fs.writeFile(targetPath, markdownRaw, "utf8");
  return {
    canceled: false,
    filePath: targetPath,
    baseDir: path.dirname(targetPath)
  };
}

function renderPreview(request: PreviewRenderRequest): PreviewRenderResult {
  const previewRender = renderMarkdown(request.markdownRaw, request.markdownFilePath);
  return {
    ...previewRender,
    documentHtml: buildDocumentHtml(previewRender, request.stylePresetValues, request.customCss, "preview")
  };
}

function buildPrintTemplate(content: string, align: "left" | "center") {
  if (!content.trim()) {
    return "<div></div>";
  }

  return `
    <div style="
      width: 100%;
      font-size: 9px;
      color: #5b5143;
      padding: 0 10mm;
      box-sizing: border-box;
      font-family: 'Noto Sans SC', 'Microsoft YaHei', sans-serif;
      text-align: ${align};
    ">
      ${content}
    </div>
  `;
}

async function exportPdf(request: PdfExportRequest) {
  const previewRender = renderPreview(request);
  const defaultName = request.suggestedFileName ?? "document.pdf";
  const saveResult = await dialog.showSaveDialog({
    title: "导出 PDF",
    defaultPath: defaultName,
    filters: [{ name: "PDF", extensions: ["pdf"] }]
  });

  if (saveResult.canceled || !saveResult.filePath) {
    return {
      canceled: true,
      filePath: null
    };
  }

  const printWindow = new BrowserWindow({
    show: false,
    webPreferences: {
      sandbox: false
    }
  });

  try {
    const marginInches = Number((request.pdfOptions.marginMm / 25.4).toFixed(4));
    const printHtml = buildDocumentHtml(previewRender, request.stylePresetValues, request.customCss, "print");
    const printableHtml = await inlineLocalImagesForPdf(printHtml);
    const tempHtmlPath = path.join(
      os.tmpdir(),
      `pdf-generator-export-${Date.now()}-${Math.random().toString(36).slice(2)}.html`
    );

    await fs.writeFile(tempHtmlPath, printableHtml, "utf8");
    await printWindow.loadFile(tempHtmlPath);
    await printWindow.webContents.executeJavaScript(`
      new Promise((resolve) => {
        const startedAt = Date.now();
        const check = () => {
          if (window.__PDF_GENERATOR_READY__ === true) {
            resolve(true);
            return;
          }

          if (Date.now() - startedAt > 15000) {
            resolve(false);
            return;
          }

          setTimeout(check, 120);
        };

        check();
      })
    `);
    const pdfBuffer = await printWindow.webContents.printToPDF({
      pageSize: request.pdfOptions.pageSize,
      landscape: request.pdfOptions.orientation === "landscape",
      printBackground: request.pdfOptions.printBackground,
      margins: {
        top: marginInches,
        bottom: marginInches,
        left: marginInches,
        right: marginInches
      },
      displayHeaderFooter: request.pdfOptions.headerEnabled || request.pdfOptions.footerEnabled,
      headerTemplate: request.pdfOptions.headerEnabled
        ? buildPrintTemplate(request.pdfOptions.headerText, "left")
        : "<div></div>",
      footerTemplate: request.pdfOptions.footerEnabled
        ? buildPrintTemplate(request.pdfOptions.footerText, "center")
        : "<div></div>"
    });

    await fs.writeFile(saveResult.filePath, pdfBuffer);
    return {
      canceled: false,
      filePath: saveResult.filePath,
      assetWarnings: previewRender.assetWarnings
    };
  } catch (error) {
    return {
      canceled: false,
      filePath: null,
      error: error instanceof Error ? error.message : String(error)
    };
  } finally {
    try {
      const tempFiles = await fs.readdir(os.tmpdir());
      const staleExports = tempFiles
        .filter((name) => name.startsWith("pdf-generator-export-") && name.endsWith(".html"))
        .slice(0, 20);

      await Promise.all(
        staleExports.map((name) =>
          fs.rm(path.join(os.tmpdir(), name), { force: true })
        )
      );
    } catch {
      // Ignore temp cleanup failures.
    }
    printWindow.destroy();
  }
}

app.whenReady().then(async () => {
  ipcMain.handle("document:open", async () => {
    const result = await dialog.showOpenDialog({
      title: "打开 Markdown 文件",
      filters: [{ name: "Markdown", extensions: ["md", "markdown"] }],
      properties: ["openFile"]
    });

    if (result.canceled || result.filePaths.length === 0) {
      return {
        filePath: null,
        baseDir: null,
        markdownRaw: ""
      } satisfies OpenDocumentResult;
    }

    return readMarkdown(result.filePaths[0]);
  });

  ipcMain.handle("document:reload", async (_, filePath: string) => readMarkdown(filePath));

  ipcMain.handle("document:save", async (_, payload: { markdownRaw: string; filePath: string | null }) =>
    saveMarkdown(payload.markdownRaw, payload.filePath)
  );

  ipcMain.handle("preview:render", async (_, request: PreviewRenderRequest) => renderPreview(request));

  ipcMain.handle("pdf:export", async (_, request: PdfExportRequest) => exportPdf(request));

  ipcMain.handle("style:export", async (_, payload: StyleFilePayload) => {
    const result = await dialog.showSaveDialog({
      title: "导出样式方案",
      defaultPath: "style-profile.json",
      filters: [{ name: "JSON", extensions: ["json"] }]
    });

    if (result.canceled || !result.filePath) {
      return { canceled: true };
    }

    await fs.writeFile(result.filePath, JSON.stringify(payload, null, 2), "utf8");
    return { canceled: false, filePath: result.filePath };
  });

  ipcMain.handle("style:import", async () => {
    const result = await dialog.showOpenDialog({
      title: "导入样式方案",
      filters: [{ name: "JSON", extensions: ["json"] }],
      properties: ["openFile"]
    });

    if (result.canceled || result.filePaths.length === 0) {
      return { canceled: true, payload: null };
    }

    const raw = await fs.readFile(result.filePaths[0], "utf8");
    const payload = JSON.parse(raw) as Partial<StyleFilePayload>;

    return {
      canceled: false,
      payload: {
        version: 1,
        stylePresetValues: {
          ...defaultStylePresetValues,
          ...payload.stylePresetValues
        },
        customCss: payload.customCss ?? ""
      } satisfies StyleFilePayload
    };
  });

  await createWindow();

  app.on("activate", async () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      await createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
