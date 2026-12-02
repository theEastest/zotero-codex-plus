# Verification

- After changing Zotero runtime behavior, read `.cursor/skills/verify-zotero-codex/SKILL.md` and the affected feature recipe. Run the relevant native Zotero path in an isolated profile, and inspect its actions, resulting state, and screenshots. Run `npm test` when the changed behavior has test coverage.
- For documentation, CI, and other changes without an affected native user path, run the applicable checks. If a relevant native path cannot be run, record the reason and the remaining unverified behavior. Passing static checks or the browser preview does not establish native behavior.
- Put the verification report in the pull request description under **Verification**. State the checks and native entry points run, their results, links to evidence reviewers can access, and any skipped paths or limitations. Report failed checks explicitly. Do not add a verification report or generated evidence to Git; keep credentials and the isolated profile's `scratch/` directory out of the PR.
- Contributor privacy applies to verification skills and all tests. Use synthetic identities and disposable fixtures; never disclose personal absolute paths, private account details, or credentials in prompts, shared output, screenshots, reports, or commits. Before running tests or sharing evidence, follow the [verification privacy rules](.cursor/skills/verify-zotero-codex/SKILL.md#contributor-privacy).
- Use invented document titles, authors, identifiers, prose, and formulas in all tests, mocked conversations, and verification fixtures. Do not include real paper titles, abstracts, quotations, research model names, dataset names, or paper identifiers, even from public sources. Preserve only the syntax needed to reproduce the behavior, and replace the surrounding content with generic examples.

## 科研导读与原文讨论

- 从 Zotero 侧栏接收导读请求。主推理服务和模型由用户选择，复核独立开启并可选择另一服务和模型。使用已有 CLI 登录权益。无登录的集成验收使用隔离配置和模拟 CLI。
- 先确认当前条目、具体 PDF 附件和实际阅读的页范围。提取全文并保留物理页界，技术结论逐条附原句、从 1 开始的 PDF 页码和章节号（无编号时用标题）。缺少证据时明确指出。无法读取完整文献时标出已读范围。
- 首先分析相对基线的增量、数学或物理假设、架构改动和局限。区分作者论断、实验证据与推测。复核开启时让复核模型独立检查相同证据，展示影响结论的分歧。
- 然后生成 Mermaid mindmap，写入当前文献的 Better Notes 兼容子笔记。用黄色 #ffd400 在原文锚定有引文的结论，用紫色 #a28ae5 写入合计 2–3 个启发式问题。定位歧义时报告候选位置。
- 用户点击“继续讨论”后读取新增或编辑过的批注，包括仍为紫色的问题。保留用户原话与已有轮次，在同一批注中以 [User] 和 [AI] 区分发言。依据同一附件中的原文追加回答并转为绿色 #5fb236。蓝色 #2ea8e5 表示用户独立批注。已掌握状态由用户确认。
- 写入论文、笔记与批注使用 Zotero 原生接口。导出时保留附件版本、原文、颜色和完整对话，默认使用嵌入模式，打印归档使用扁平化模式。

## 本轮科研侧栏升级的追加验收目标

科研默认设置中，主推理、独立复核和段落卡片推理分别提供供应商、模型和推理强度三个下拉选择器。模型列表随供应商更新，支持自定义模型 ID，独立复核可关闭。切换文献或重开 Zotero 后保留选择。以实际模型调用参数验证配置生效，覆盖段落卡片内部导读与分析。

## 段落脉络工具链

- 从侧栏收到“段落脉络图”请求时，使用当前附件的 key 调用 `read_paper_paragraphs`，按 next_start 读取至结尾。区分物理页码、附件版本和图谱修订号。
- 参考已保存节点，让 `draft_paragraph_analysis` 按功能的主模型、强度与复核配置起草关系或段落导读。每个段落卡片以主导功能分类命名，附不超过 15 字的中文动宾短句说明该段做了什么。旧节点用 feature=labels 补标题。关系方向从较早段落指向当前段落，主前驱列第一项，补充前驱另列。没有依据可作为独立根节点。
- 使用 `save_paragraph_analysis` 保存验证后的批次。发生修订冲突应重新读取相关节点，保留已有导读。用 `focus_paper_paragraph` 导航到指定段落；跨页段落可指定目标页。向读者报告覆盖范围与无文本层页。

- 开始整篇分析时在 Zotero 内打开横向段落图。每个节点写一句完整简介，再写段内简析。原文、物理页定位和可明确匹配的原图由插件提供。

- 先用 feature=merge 让 Codex 根据同节相邻原文判断短段应保留或合并，保存判断后重新读取章节。按 draft 返回的 groupKey 保存合并卡片的分析。
- 分析段落图先读取 chapters；在 read 和 draft 中传对应 chapter，按章内 next_start 翻页。寻找有证据的非相邻承接、转折、实验验证与并列关系，逐条解释。章内结构导览线只用于导航。
