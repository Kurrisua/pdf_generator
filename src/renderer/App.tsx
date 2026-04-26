import { type DragEvent, useEffect, useMemo, useRef, useState } from "react";
import reportTemplateCss from "./style-templates/experiment-report.css?raw";
import { defaultCustomCss, defaultPdfOptions, defaultStylePresetValues } from "../shared/defaults";
import type {
  AppState,
  ImageFit,
  Orientation,
  PageSize,
  PdfOptions,
  PreviewRenderResult,
  StylePresetValues
} from "../shared/types";

const initialState: AppState = {
  markdownFilePath: null,
  markdownBaseDir: null,
  markdownRaw: "",
  resolvedHtml: "",
  stylePresetValues: defaultStylePresetValues,
  customCss: defaultCustomCss,
  pdfOptions: defaultPdfOptions,
  assetWarnings: []
};

type StatusTone = "idle" | "success" | "warning" | "error";

export function App() {
  const [state, setState] = useState<AppState>(initialState);
  const [status, setStatus] = useState("等待导入 Markdown 文件");
  const [statusTone, setStatusTone] = useState<StatusTone>("idle");
  const [isBusy, setIsBusy] = useState(false);
  const [isDragActive, setIsDragActive] = useState(false);
  const previewRequestIdRef = useRef(0);

  async function runPreview(nextState: AppState) {
    const requestId = previewRequestIdRef.current + 1;
    previewRequestIdRef.current = requestId;

    const preview = (await window.pdfGenerator.renderPreview({
      markdownRaw: nextState.markdownRaw,
      markdownFilePath: nextState.markdownFilePath,
      stylePresetValues: nextState.stylePresetValues,
      customCss: nextState.customCss
    })) as PreviewRenderResult;

    if (requestId !== previewRequestIdRef.current) {
      return;
    }

    setState((current) => ({
      ...current,
      resolvedHtml: preview.documentHtml,
      assetWarnings: preview.assetWarnings
    }));

    if (preview.assetWarnings.length > 0) {
      setStatus(`预览已更新，有 ${preview.assetWarnings.length} 个本地资源未找到`);
      setStatusTone("warning");
    } else {
      setStatus("预览已更新");
      setStatusTone("success");
    }
  }

  async function loadDocumentFromPath(filePath: string, source: "open" | "reload" | "drop") {
    const result = await window.pdfGenerator.reloadDocument(filePath);
    const nextState: AppState = {
      ...state,
      markdownFilePath: result.filePath,
      markdownBaseDir: result.baseDir,
      markdownRaw: result.markdownRaw
    };

    setState(nextState);
    await runPreview(nextState);

    if (source === "drop") {
      setStatus(`已拖入 ${result.filePath}`);
    } else if (source === "reload") {
      setStatus("已重新加载 Markdown 文件");
    } else {
      setStatus(`已打开 ${result.filePath}`);
    }
    setStatusTone("success");
  }

  async function openDocument() {
    setIsBusy(true);
    try {
      const result = await window.pdfGenerator.openDocument();
      if (!result.filePath) {
        setStatus("已取消打开文件");
        setStatusTone("idle");
        return;
      }

      const nextState: AppState = {
        ...state,
        markdownFilePath: result.filePath,
        markdownBaseDir: result.baseDir,
        markdownRaw: result.markdownRaw
      };

      setState(nextState);
      await runPreview(nextState);
      setStatus(`已打开 ${result.filePath}`);
      setStatusTone("success");
    } catch (error) {
      console.error(error);
      setStatus("打开文件失败");
      setStatusTone("error");
    } finally {
      setIsBusy(false);
    }
  }

  async function reloadDocument() {
    if (!state.markdownFilePath) {
      return;
    }

    setIsBusy(true);
    try {
      await loadDocumentFromPath(state.markdownFilePath, "reload");
    } catch (error) {
      console.error(error);
      setStatus("重新加载失败");
      setStatusTone("error");
    } finally {
      setIsBusy(false);
    }
  }

  async function saveDocument() {
    setIsBusy(true);
    try {
      const result = await window.pdfGenerator.saveDocument({
        markdownRaw: state.markdownRaw,
        filePath: state.markdownFilePath
      });

      if (result.canceled || !result.filePath) {
        setStatus("已取消保存 Markdown");
        setStatusTone("idle");
        return;
      }

      setState((current) => ({
        ...current,
        markdownFilePath: result.filePath,
        markdownBaseDir: result.baseDir
      }));
      setStatus(`Markdown 已保存到 ${result.filePath}`);
      setStatusTone("success");
    } catch (error) {
      console.error(error);
      setStatus("保存 Markdown 失败");
      setStatusTone("error");
    } finally {
      setIsBusy(false);
    }
  }

  async function exportPdf() {
    if (!state.markdownFilePath) {
      setStatus("请先导入 Markdown 文件");
      setStatusTone("warning");
      return;
    }

    setIsBusy(true);
    try {
      const suggestedFileName = state.markdownFilePath.replace(/\.(md|markdown)$/i, ".pdf");
      const result = await window.pdfGenerator.exportPdf({
        markdownRaw: state.markdownRaw,
        markdownFilePath: state.markdownFilePath,
        stylePresetValues: state.stylePresetValues,
        customCss: state.customCss,
        pdfOptions: state.pdfOptions,
        suggestedFileName
      });

      if (result.canceled) {
        setStatus("已取消导出 PDF");
        setStatusTone("idle");
        return;
      }

      if (result.error || !result.filePath) {
        setStatus(`导出 PDF 失败: ${result.error ?? "未生成文件"}`);
        setStatusTone("error");
        return;
      }

      setStatus(`PDF 已导出到 ${result.filePath}`);
      setStatusTone(result.assetWarnings?.length ? "warning" : "success");
    } catch (error) {
      console.error(error);
      setStatus("导出 PDF 失败");
      setStatusTone("error");
    } finally {
      setIsBusy(false);
    }
  }

  async function importStyle() {
    setIsBusy(true);
    try {
      const result = await window.pdfGenerator.importStyle();
      if (result.canceled || !result.payload) {
        setStatus("已取消导入样式方案");
        setStatusTone("idle");
        return;
      }

      const nextPdfOptions: PdfOptions = {
        pageSize: result.payload.stylePresetValues.pageSize,
        orientation: result.payload.stylePresetValues.orientation,
        marginMm: result.payload.stylePresetValues.marginMm,
        printBackground: result.payload.stylePresetValues.printBackground,
        headerEnabled: result.payload.stylePresetValues.headerEnabled,
        footerEnabled: result.payload.stylePresetValues.footerEnabled,
        headerText: result.payload.stylePresetValues.headerText,
        footerText: result.payload.stylePresetValues.footerText
      };

      const nextState: AppState = {
        ...state,
        stylePresetValues: result.payload.stylePresetValues,
        customCss: result.payload.customCss,
        pdfOptions: nextPdfOptions
      };

      setState(nextState);
      if (nextState.markdownRaw) {
        await runPreview(nextState);
      }

      setStatus("样式方案已导入");
      setStatusTone("success");
    } catch (error) {
      console.error(error);
      setStatus("导入样式失败");
      setStatusTone("error");
    } finally {
      setIsBusy(false);
    }
  }

  async function exportStyle() {
    setIsBusy(true);
    try {
      const result = await window.pdfGenerator.exportStyle({
        version: 1,
        stylePresetValues: state.stylePresetValues,
        customCss: state.customCss
      });

      if (result.canceled) {
        setStatus("已取消导出样式方案");
        setStatusTone("idle");
        return;
      }

      setStatus(`样式方案已导出到 ${result.filePath}`);
      setStatusTone("success");
    } catch (error) {
      console.error(error);
      setStatus("导出样式失败");
      setStatusTone("error");
    } finally {
      setIsBusy(false);
    }
  }

  function updatePreset<K extends keyof StylePresetValues>(key: K, value: StylePresetValues[K]) {
    setState((current) => {
      const nextPresetValues: StylePresetValues = {
        ...current.stylePresetValues,
        [key]: value
      };

      return {
        ...current,
        stylePresetValues: nextPresetValues,
        pdfOptions: {
          ...current.pdfOptions,
          pageSize: nextPresetValues.pageSize,
          orientation: nextPresetValues.orientation,
          marginMm: nextPresetValues.marginMm,
          printBackground: nextPresetValues.printBackground,
          headerEnabled: nextPresetValues.headerEnabled,
          footerEnabled: nextPresetValues.footerEnabled,
          headerText: nextPresetValues.headerText,
          footerText: nextPresetValues.footerText
        }
      };
    });
  }

  function applyReportTemplate() {
    setState((current) => ({
      ...current,
      customCss: reportTemplateCss
    }));
    setStatus("已应用实验报告模板");
    setStatusTone("success");
  }

  function resetCustomCss() {
    setState((current) => ({
      ...current,
      customCss: defaultCustomCss
    }));
    setStatus("已恢复默认高级 CSS");
    setStatusTone("idle");
  }

  async function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDragActive(false);

    const file = event.dataTransfer.files?.[0];
    if (!file) {
      setStatus("未检测到拖入文件");
      setStatusTone("warning");
      return;
    }

    const filePath = window.pdfGenerator.getPathForFile(file);
    if (!filePath) {
      setStatus("拖拽文件失败，请改用“打开文件”");
      setStatusTone("warning");
      return;
    }

    if (!/\.(md|markdown)$/i.test(filePath)) {
      setStatus("请拖入 .md 或 .markdown 文件");
      setStatusTone("warning");
      return;
    }

    setIsBusy(true);
    try {
      await loadDocumentFromPath(filePath, "drop");
    } catch (error) {
      console.error(error);
      setStatus("拖拽导入失败");
      setStatusTone("error");
    } finally {
      setIsBusy(false);
    }
  }

  useEffect(() => {
    if (!state.markdownRaw) {
      return;
    }

    const timeout = window.setTimeout(() => {
      const snapshot = state;
      runPreview(snapshot).catch((error) => {
        console.error(error);
        setStatus("实时预览更新失败");
        setStatusTone("error");
      });
    }, 360);

    return () => window.clearTimeout(timeout);
  }, [state.markdownRaw, state.markdownFilePath, state.stylePresetValues, state.customCss]);

  const fileSummary = useMemo(() => {
    if (!state.markdownFilePath) {
      return "未选择 Markdown 文件";
    }

    return state.markdownFilePath;
  }, [state.markdownFilePath]);

  return (
    <div className="app-shell">
      <header className="toolbar">
        <div className="toolbar__title">
          <p className="eyebrow">Markdown -&gt; PDF Desktop</p>
          <h1>PDF Generator</h1>
        </div>
        <div className="toolbar__actions">
          <button onClick={openDocument} disabled={isBusy}>
            打开文件
          </button>
          <button onClick={saveDocument} disabled={isBusy || !state.markdownRaw}>
            保存 Markdown
          </button>
          <button onClick={reloadDocument} disabled={isBusy || !state.markdownFilePath}>
            重新加载
          </button>
          <button onClick={importStyle} disabled={isBusy}>
            导入样式
          </button>
          <button onClick={exportStyle} disabled={isBusy}>
            导出样式
          </button>
          <button className="primary" onClick={exportPdf} disabled={isBusy || !state.markdownFilePath}>
            生成 PDF
          </button>
        </div>
      </header>

      <section className="workspace">
        <aside className="panel panel--left">
          <section className="card dropzone-card">
            <div
              className={`dropzone${isDragActive ? " dropzone--active" : ""}`}
              onDragEnter={(event) => {
                event.preventDefault();
                setIsDragActive(true);
              }}
              onDragOver={(event) => {
                event.preventDefault();
                event.dataTransfer.dropEffect = "copy";
                setIsDragActive(true);
              }}
              onDragLeave={(event) => {
                event.preventDefault();
                if (event.currentTarget.contains(event.relatedTarget as Node | null)) {
                  return;
                }
                setIsDragActive(false);
              }}
              onDrop={handleDrop}
            >
              <p>拖拽 `.md` 文件到这里</p>
              <span>支持本地 Markdown 文件拖入，并按真实路径解析图片、公式、Mermaid 和分页预览。</span>
            </div>
            <div className="status-row">
              <strong>当前文件</strong>
              <span title={fileSummary}>{fileSummary}</span>
            </div>
          </section>

          <section className="card form-card">
            <div className="section-title">
              <h2>Markdown 编辑</h2>
              <p>可以直接在这里编辑 Markdown，预览和导出会实时同步。</p>
            </div>
            <textarea
              className="markdown-editor"
              value={state.markdownRaw}
              onChange={(event) => {
                const markdownRaw = event.target.value;
                setState((current) => ({
                  ...current,
                  markdownRaw
                }));
              }}
              placeholder="在这里直接编辑 Markdown 内容..."
              spellCheck={false}
            />
          </section>

          <section className="card form-card">
            <div className="section-title">
              <h2>页面与字体</h2>
              <p>控制 PDF 基础版式，预览会以分页形式实时同步。</p>
            </div>
            <div className="control-grid">
              <SelectControl
                label="纸张"
                value={state.stylePresetValues.pageSize}
                options={[
                  ["A4", "A4"],
                  ["Letter", "Letter"]
                ]}
                onChange={(value) => updatePreset("pageSize", value as PageSize)}
              />
              <SelectControl
                label="方向"
                value={state.stylePresetValues.orientation}
                options={[
                  ["portrait", "纵向"],
                  ["landscape", "横向"]
                ]}
                onChange={(value) => updatePreset("orientation", value as Orientation)}
              />
              <RangeControl
                label="页边距 (mm)"
                min={8}
                max={36}
                step={1}
                value={state.stylePresetValues.marginMm}
                onChange={(value) => updatePreset("marginMm", value)}
              />
              <RangeControl
                label="正文宽度 (%)"
                min={70}
                max={100}
                step={1}
                value={state.stylePresetValues.contentWidthPercent}
                onChange={(value) => updatePreset("contentWidthPercent", value)}
              />
              <TextControl
                label="字体族"
                value={state.stylePresetValues.baseFontFamily}
                onChange={(value) => updatePreset("baseFontFamily", value)}
              />
              <RangeControl
                label="正文字号 (px)"
                min={12}
                max={22}
                step={1}
                value={state.stylePresetValues.baseFontSizePx}
                onChange={(value) => updatePreset("baseFontSizePx", value)}
              />
              <RangeControl
                label="行高"
                min={1.2}
                max={2.2}
                step={0.05}
                value={state.stylePresetValues.lineHeight}
                onChange={(value) => updatePreset("lineHeight", value)}
              />
              <RangeControl
                label="段落间距"
                min={0.5}
                max={2}
                step={0.05}
                value={state.stylePresetValues.paragraphSpacingEm}
                onChange={(value) => updatePreset("paragraphSpacingEm", value)}
              />
              <RangeControl
                label="标题倍率"
                min={1}
                max={1.45}
                step={0.01}
                value={state.stylePresetValues.headingScale}
                onChange={(value) => updatePreset("headingScale", value)}
              />
            </div>
          </section>

          <section className="card form-card">
            <div className="section-title">
              <h2>代码、表格与图片</h2>
              <p>控制代码高亮、表格密度、图片策略，以及分页时这些块级内容是否允许跨页。</p>
            </div>
            <div className="control-grid">
              <RangeControl
                label="代码字号 (px)"
                min={12}
                max={18}
                step={1}
                value={state.stylePresetValues.codeFontSizePx}
                onChange={(value) => updatePreset("codeFontSizePx", value)}
              />
              <SelectControl
                label="代码主题"
                value={state.stylePresetValues.codeTheme}
                options={[
                  ["light", "浅色"],
                  ["dark", "深色"]
                ]}
                onChange={(value) => updatePreset("codeTheme", value as "light" | "dark")}
              />
              <ToggleControl
                label="紧凑表格"
                checked={state.stylePresetValues.tableCompact}
                onChange={(value) => updatePreset("tableCompact", value)}
              />
              <SelectControl
                label="图片宽度策略"
                value={state.stylePresetValues.imageFit}
                options={[
                  ["content-width", "适配正文宽度"],
                  ["natural", "保留原始宽度"],
                  ["page-width", "铺满页面宽度"]
                ]}
                onChange={(value) => updatePreset("imageFit", value as ImageFit)}
              />
              <RangeControl
                label="图片最大宽度 (%)"
                min={40}
                max={100}
                step={1}
                value={state.stylePresetValues.imageMaxWidthPercent}
                onChange={(value) => updatePreset("imageMaxWidthPercent", value)}
              />
              <ToggleControl
                label="代码块允许跨页切分"
                checked={state.stylePresetValues.allowCodeBlockSplit}
                onChange={(value) => updatePreset("allowCodeBlockSplit", value)}
              />
              <ToggleControl
                label="表格允许跨页切分"
                checked={state.stylePresetValues.allowTableSplit}
                onChange={(value) => updatePreset("allowTableSplit", value)}
              />
              <ToggleControl
                label="引用块允许跨页切分"
                checked={state.stylePresetValues.allowBlockquoteSplit}
                onChange={(value) => updatePreset("allowBlockquoteSplit", value)}
              />
              <ToggleControl
                label="图片允许跨页切分"
                checked={state.stylePresetValues.allowImageSplit}
                onChange={(value) => updatePreset("allowImageSplit", value)}
              />
              <ToggleControl
                label="导出背景色"
                checked={state.stylePresetValues.printBackground}
                onChange={(value) => updatePreset("printBackground", value)}
              />
            </div>
          </section>

          <section className="card form-card">
            <div className="section-title">
              <h2>页眉与页脚</h2>
              <p>预览与导出都会沿用这里的打印设置。</p>
            </div>
            <div className="control-grid">
              <ToggleControl
                label="启用页眉"
                checked={state.stylePresetValues.headerEnabled}
                onChange={(value) => updatePreset("headerEnabled", value)}
              />
              <TextControl
                label="页眉文本"
                value={state.stylePresetValues.headerText}
                onChange={(value) => updatePreset("headerText", value)}
              />
              <ToggleControl
                label="启用页脚"
                checked={state.stylePresetValues.footerEnabled}
                onChange={(value) => updatePreset("footerEnabled", value)}
              />
              <TextControl
                label="页脚文本"
                value={state.stylePresetValues.footerText}
                onChange={(value) => updatePreset("footerText", value)}
              />
            </div>
          </section>

          <section className="card editor-card">
            <div className="section-title">
              <h2>高级 CSS</h2>
              <p>提供实验报告模板，也允许你继续手写覆盖。</p>
            </div>
            <div className="template-actions">
              <button type="button" onClick={applyReportTemplate} disabled={isBusy}>
                应用实验报告模板
              </button>
              <button type="button" onClick={resetCustomCss} disabled={isBusy}>
                恢复默认 CSS
              </button>
            </div>
            <textarea
              value={state.customCss}
              onChange={(event) => {
                setState((current) => ({
                  ...current,
                  customCss: event.target.value
                }));
              }}
              spellCheck={false}
            />
          </section>
        </aside>

        <main className="panel panel--right">
          <section className="preview-header">
            <div>
              <p className={`status status--${statusTone}`}>{status}</p>
              <h2>分页预览</h2>
            </div>
            <div className="preview-meta">
              <span>图片警告: {state.assetWarnings.length}</span>
              <span>
                {state.stylePresetValues.pageSize} / {state.stylePresetValues.orientation === "portrait" ? "纵向" : "横向"}
              </span>
              <span>代码切分: {state.stylePresetValues.allowCodeBlockSplit ? "允许" : "整块保留"}</span>
              <span>表格切分: {state.stylePresetValues.allowTableSplit ? "允许" : "整块保留"}</span>
            </div>
          </section>

          <section className="preview-surface">
            {state.resolvedHtml ? (
              <iframe title="markdown-preview" srcDoc={state.resolvedHtml} />
            ) : (
              <div className="empty-preview">
                <h3>把 Markdown 文件放进来，右侧就会显示分页后的版式效果</h3>
                <p>支持本地图片、公式、Mermaid、代码高亮和分页控制。</p>
              </div>
            )}
          </section>

          {state.assetWarnings.length > 0 ? (
            <section className="warning-card">
              <h3>未找到的本地资源</h3>
              <ul>
                {state.assetWarnings.map((warning) => (
                  <li key={`${warning.originalSrc}-${warning.resolvedPath}`}>
                    <strong>{warning.originalSrc}</strong>
                    <span>{warning.resolvedPath}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </main>
      </section>
    </div>
  );
}

interface SelectControlProps {
  label: string;
  value: string;
  options: Array<[string, string]>;
  onChange: (value: string) => void;
}

function SelectControl({ label, value, options, onChange }: SelectControlProps) {
  return (
    <label className="control">
      <span>{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map(([optionValue, text]) => (
          <option value={optionValue} key={optionValue}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}

interface RangeControlProps {
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (value: number) => void;
}

function RangeControl({ label, min, max, step, value, onChange }: RangeControlProps) {
  return (
    <label className="control">
      <div className="control__heading">
        <span>{label}</span>
        <strong>{value}</strong>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </label>
  );
}

interface TextControlProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
}

function TextControl({ label, value, onChange }: TextControlProps) {
  return (
    <label className="control">
      <span>{label}</span>
      <input type="text" value={value} onChange={(event) => onChange(event.target.value)} />
    </label>
  );
}

interface ToggleControlProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

function ToggleControl({ label, checked, onChange }: ToggleControlProps) {
  return (
    <label className="toggle">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span>{label}</span>
    </label>
  );
}
