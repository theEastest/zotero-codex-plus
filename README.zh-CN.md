# Zotero Codex Plus

在 Zotero 10 里按章节读论文。侧栏把原文段落整理成可拖动的脉络图，点开一张卡片就能读原文、看配图、回答问题，再跳回 PDF 核对证据。论文、笔记和批注保存在 Zotero。

[下载最新插件](https://github.com/theEastest/zotero-codex-plus/releases/latest) · [中文用户指南](docs/user-guide.zh-CN.md) · [English](README.en.md)

## 第一次使用

1. 从 Release 的 **Assets** 下载扩展名为 `.xpi` 的插件。打开 Zotero 的「工具 → 插件」，在齿轮菜单中选择「从文件安装插件」。
2. 打开一篇带有可检索 PDF 正文的文献，在右侧打开 **Codex**。点击 **科研默认设置**，选择本机已登录的推理服务、模型和强度。
3. 点击 **段落脉络图**，图会在独立窗口打开。先看章节总览，再切到某章，点击 **生成全篇标题和 AI 简析** 处理全部页签。展开感兴趣的卡片，用「原文 p.…」定位到对应页面。

## 侧栏里能做什么

| 入口 | 用法 |
| --- | --- |
| 科研默认设置 | 配置主推理、独立复核和段落卡片推理。这里也可以导出批注 PDF。 |
| 检索新论文 | 按关键词与日期检索 arXiv 或 Semantic Scholar，核对重复条目，把可下载的 PDF 导入目标分类。 |
| 段落脉络图 | 查看段落之间的承接、转折、实验证据与并列关系。折叠时显示类别与一句话总结，展开可读原文、AI 简析和问题，并追加自己的回答。 |
| 自动批注 | 导读并批注、批注全文关键处、继续讨论。 |

**每页两条**适用于「批注全文关键处」生成的自动关键批注。重复运行会核对已有标记。普通导读提问和读者自己的批注独立保留。

## 数据与兼容性

适用于 **Zotero 10.0.x**。科研推理复用 Codex CLI 或可选的 Gemini Antigravity CLI 登录。启用复核后，主推理与复核服务都会收到相关论文材料。扫描件请先添加 OCR 文本层。插件沿用上游扩展 ID，安装后会替换同一 ID 的插件，后续更新来自本 fork。

## 从源码构建

在仓库根目录使用 Node.js 22 或 24：

```sh
npm ci
npm run check
npm test
npm run build
```

安装生成的 `dist/zotero-codex-sidebar-<版本>.xpi`。Windows 原生验收使用独立 Zotero 配置、虚构论文和模拟 CLI，运行方法见[用户指南](docs/user-guide.zh-CN.md#开发者验收)。

本项目 fork 自 [RTLiang/zotero-codex](https://github.com/RTLiang/zotero-codex)，遵循 [MIT 许可证](LICENSE)。
