# PDF Generator

本地 Markdown 转 PDF 桌面工具，重点解决两类常见问题：

- Markdown 中的本地图片路径在桌面环境下稳定解析
- 导出 PDF 时样式可视化调整，同时支持高级 CSS 覆盖

当前项目基于 `Electron + React + TypeScript + Vite`，面向 Windows 本地离线使用。

## 功能概览

- 打开或拖拽导入 `.md` / `.markdown` 文件
- 解析相对路径图片、Windows 绝对路径图片、Typora 风格图片路径
- 实时预览 Markdown 排版
- 调整纸张、页边距、字体、代码块、表格、图片宽度策略
- 直接编辑高级 CSS
- 内置“实验报告风格” CSS 模板
- 导出和导入样式方案
- 生成 PDF，并在导出前内联本地图片，避免 PDF 丢图

## 项目结构

- `src/main`: Electron 主进程、Markdown 解析、PDF 导出
- `src/preload`: 安全桥接 API
- `src/renderer`: React 图形界面
- `src/renderer/style-templates/experiment-report.css`: 实验报告风格模板
- `src/shared`: 共享类型与默认配置
- `src/tests`: 基础回归测试

## 环境要求

- Windows
- Node.js 24+
- npm 11+

已验证环境：

- `node v24.14.0`
- `npm 11.9.0`

## 安装与运行

```bash
npm install
npm run build
npm start
```

如果 Electron 下载失败，可以重试：

```bash
npm run repair:electron
```

## 开发命令

安装依赖：

```bash
npm install
```

构建应用：

```bash
npm run build
```

运行测试：

```bash
npm test
```

启动桌面应用：

```bash
npm start
```

生成安装产物：

```bash
npx electron-builder --win --dir
```

如果网络允许并且安装器依赖可下载，也可以尝试：

```bash
npm run package
```

## 使用方式

1. 打开应用后，点击“打开文件”，或把 Markdown 文件直接拖到左侧拖拽区域。
2. 应用会以 Markdown 文件所在目录为基准解析本地图片。
3. 左侧面板可以调整页面版式，也可以直接编辑高级 CSS。
4. 如果你在写课程实验、课程作业或技术报告，可以点击“应用实验报告模板”。
5. 点击“生成 PDF”后，选择输出位置即可导出。

## 图片路径支持

支持的典型写法包括：

```md
![img](./images/a.png)
![img](../assets/a.png)
![img](C:\docs\img\a.png)
<img src="./images/a.png" />
```

同时也兼容 Typora 常见的绝对路径图片引用。

## 样式模板

实验报告模板位于：

- [experiment-report.css](src/renderer/style-templates/experiment-report.css)

这个模板偏向实验报告、课程作业、技术说明文档，特点是：

- 更接近纸质报告的排版气质
- 标题层级更清晰
- 正文更适合长段落阅读
- 表格、代码块、图片边框更稳重

## 打包说明

当前项目可以稳定生成 `win-unpacked` 目录形式的可运行桌面应用。

如果安装器打包失败，通常不是应用代码本身有问题，而是 `electron-builder` 依赖下载失败，例如：

- `winCodeSign`
- `nsis`

此时仍然可以直接使用 `dist/win-unpacked/PDF Generator.exe`。

## 测试覆盖

当前测试覆盖了以下关键路径：

- 相对路径图片解析
- 缺失图片警告
- URL 编码后的 Windows 绝对路径恢复
- Markdown / HTML 图片统一处理
- PDF 导出前本地图片内联

## 开源状态

项目代码已经整理为适合公开仓库的结构，但当前机器还没有登录 GitHub CLI：

```bash
gh auth login
```

登录后可以在项目目录执行：

```bash
git init -b main
git add .
git commit -m "Initial release of PDF Generator"
gh repo create <your-repo-name> --public --source . --remote origin --push
```

如果你希望我继续替你完成这一步，只要本机先登录 GitHub，我就可以直接把项目推到公共仓库。
