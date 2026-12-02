# Zotero Codex Plus

Read a paper from its chapter outline down to the original PDF passage in the Zotero 10 sidebar. The paragraph map connects claims, experiments and supporting evidence. Expand a card to see the source, the model’s explanation, optional figures and questions.

[Download the latest XPI](https://github.com/theEastest/zotero-codex-plus/releases/latest) · [中文首页](README.md) · [User guide in Chinese](docs/user-guide.zh-CN.md)

## Get started

1. In Zotero 10.0.x, open Tools → Plugins and use the gear menu to install the downloaded XPI.
2. Open an attached PDF with a searchable text layer. Open Codex in the right sidebar. In Research defaults, select the provider, model and reasoning effort for the lead model, optional independent reviewer and paragraph cards. Use an existing Codex CLI or Gemini Antigravity CLI session.
3. Open the paragraph map in its default separate window. Use the overview to choose a chapter and generate titles and explanations for the full paper. Expand a card or follow its page link to check the text.
4. Under Auto annotations, use Annotate key passages to add up to two automatic key highlights per physical page, including marks from previous runs. Add your own comments in Zotero. Export an embedded or printable PDF from the research settings.

Zotero stores the library and annotations. Research inference sends relevant text and comments to the selected providers. Search contacts arXiv or Semantic Scholar. This fork shares the upstream extension ID and uses its own release feed.

## Build

Use Node.js 22 or 24. Run `npm ci`, `npm run check`, `npm test` and `npm run build`. The XPI is written to `dist/`.

Based on [RTLiang/zotero-codex](https://github.com/RTLiang/zotero-codex). [MIT license](LICENSE).
