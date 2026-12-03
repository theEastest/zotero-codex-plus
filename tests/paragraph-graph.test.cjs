const test = require("node:test");
const assert = require("node:assert/strict");
const api = require("../content/research/paragraph-graph.js");
const models = require("../content/research/models.js");
test("logical paragraphs keep both page anchors and skip a blank page", () => {
  const paragraph = (text, page, extra = {}) => ({
    type: "paragraph",
    anchor: { pageRects: [[page, 1, 2, 20, 9]] },
    content: [{ text }],
    ...extra,
  });
  const doc = {
    catalog: { pages: [{}, {}, {}] },
    content: [
      paragraph("continu-", 0, { nextPart: [1] }),
      paragraph("ation", 1, { previousPart: [0] }),
      paragraph("独立段落", 1),
    ],
  };
  const result = api.structuredBlocks(doc);
  assert.equal(result.paragraphs.length, 2);
  assert.equal(result.paragraphs[0].text, "continuation");
  assert.deepEqual(
    result.paragraphs[0].parts.map((p) => p.page),
    [1, 2],
  );
  assert.deepEqual(result.empty, [3]);
});
test("only forward, distinct, typed edges reach the diagram", () => {
  const p = { id: 3 },
    edge = { from: 1, type: "contrast", reason: "条件改变。" };
  const check = (links) => api.validate([{ id: 3, title: "新条件", links }], [p]);
  assert.equal(check([edge, { ...edge, from: 2, type: "peer" }])[0].links.length, 2);
  for (const links of [[edge, edge], [{ ...edge, from: 3 }], [{ ...edge, type: "other" }]])
    assert.throws(() => check(links));
});
test("research model profiles independently inherit or override both roles and effort", () => {
  const prefs = {
    researchPrimaryProvider: "codex",
    researchReviewProvider: "gemini",
    "researchPrimary.graph.Provider": "gemini",
    "researchPrimary.graph.Model.gemini": "fixture-model",
    "researchPrimary.graph.Effort.gemini": "high",
    "researchReview.node.Provider": "off",
  };
  const manager = { getPreference: (k) => prefs[k] };
  assert.deepEqual(models.choices(manager, "graph").primary, {
    provider: "gemini",
    model: "fixture-model",
    effort: "high",
  });
  assert.equal(models.choices(manager, "node").review, null);
  assert.equal(models.choices(manager, "discuss").review.provider, "gemini");
  assert.ok(models.cliArguments("gemini", "", "high").includes("--effort"));
  assert.ok(models.cliArguments("codex", "", "high").includes('model_reasoning_effort="high"'));
});

test("chapters keep source IDs, exclude furniture, and cap every continuation at 100", () => {
  const rows = Array.from({length:205}, (_,i)=>({id:i+1,text:"A synthetic observation."}));
  rows[0].text="1 Introduction";
  rows[1].hidden=true;
  rows[203].text="2 Method";
  const chapters=api.chaptersFor(rows);
  assert.deepEqual(chapters.map(c=>c.nodes.length),[100,100,2,2]);
  assert.equal(chapters[0].nodes[1].id,3);
  assert.equal(chapters[2].nodes.at(-1).id,203);
  assert.equal(chapters[3].nodes[0].chapter,4);
});
test("a chapter's independent components have navigation paths without inventing support",()=>{
  const nodes=[{id:1,section:"A"},{id:4,section:"A"},{id:6,section:"B"},{id:8,section:"B"}];
  const edges=api.chapterEdges(nodes,{4:{links:[{from:1,type:"experiment",reason:"Measured."}]},
    8:{links:[{from:2,type:"peer",reason:"Earlier chapter."}]}});
  assert.deepEqual(edges.map(e=>[e.from,e.to,e.type]),[[1,4,"experiment"],[1,6,"structure"],[6,8,"structure"]]);
});

test("manuscript line fragments from one source list share a card with both page anchors",()=>{
  const rows=["120 A synthetic argument", "121 continues here.", "122 Another argument."].map((text,i)=>({
    text,kind:"listitem",top:8,id:i+1,parts:[{page:i+1,rects:[[0,0,1,1]]}]}));
  const [chapter]=api.chaptersFor(rows);
  assert.deepEqual(chapter.nodes.map(n=>n.id),[1,3]);
  assert.deepEqual(chapter.nodes[0].members.map(n=>n.id),[1,2]);
  assert.equal(rows[1].readingId,1);
  assert.deepEqual(chapter.nodes[0].parts.map(p=>p.page),[1,2]);
  const links=api.chapterEdges(chapter.nodes,{3:{links:[{from:2,type:"inherit",reason:"Uses the argument."}]}});
  assert.equal(links[0].from,1);
  assert.equal(links[0].type,"inherit");
  assert.equal(links[0].sourceId,2);
  assert.equal(links[0].targetId,3);
});

test("card actions count Unicode characters and require a single role and phrase", () => {
  const label = { id: 1, category: "概念", action: "界定核心概念" };
  assert.deepEqual(api.checkedLabel(label), { category: "概念", action: label.action });
  assert.equal(api.checkedLabel({ ...label, action: "𠮷".repeat(15) }).action.length, 30);
  for (const action of ["𠮷".repeat(16), "", "说明背景。提出假设", "说明背景\n提出假设", undefined])
    assert.throws(() => api.checkedLabel({ ...label, action }));
  assert.throws(() => api.checkedLabel({ ...label, category: "不在分类中" }));
});

test("title context includes both sides of the batch and respects chapter boundaries", () => {
  const nodes = [1,3,6,8].map(id => ({id,text:"paragraph "+id}));
  const chapters = [{nodes}, {nodes:[{id:9,text:"other chapter"}]}];
  const context = api.labelNeighbors(chapters,nodes.slice(1,3),{1:{action:"设置对照"}});
  assert.deepEqual(context.map(p=>p.id), [1,8]);
  assert.equal(context[0].action,"设置对照");
});

test("research defaults resolve separately for paper, paragraph and reader replies", () => {
  const prefs = {};
  const manager = { getPreference:key => prefs[key] };
  for (const feature of ["guide", "graph", "node", "discuss"]) {
    const {primary, review} = models.choices(manager, feature);
    assert.equal(primary.model, feature === "node" ? "gpt-6.1-sol" : "gpt-6.2-astra");
    assert.equal(primary.effort, "medium");
    assert.equal(review, null);
  }
  prefs["researchPrimaryModel.codex"] = "custom";
  assert.equal(models.choices(manager,"node").primary.model, "custom");
  prefs["researchPrimary.node.Provider"] = "gemini";
  assert.deepEqual(models.choices(manager,"node").primary, {provider:"gemini",model:"",effort:""});
});

test("short fragments only join after a decision and preserve both PDF anchors and original analysis", () => {
  const nodes = ["1 Method","We measured the following","quantity.","Figure 1. Tiles"].map((text,i)=>({
    id:i+1,text,kind:i===0?"heading":"paragraph",section:"1 Method",parts:[{page:i+1,rects:[[0,0,4,4]]}]}));
  const source = {chapters:[{nodes}]};
  assert.deepEqual(api.shortNeighbors(nodes,2).map(p=>p.id),[2]);
  assert.deepEqual(api.shortNeighbors(nodes,0),[]);
  assert.deepEqual(api.shortNeighbors(nodes,3),[]);
  assert.equal(api.readingView(source,{rows:{}}).source.chapters[0].nodes.length,4);
  const state = {rows:{2:{action:"原短句",combined:{"2-3":{action:"合并短句"}}},3:{mergeInto:2}}};
  const view = api.readingView(source,state);
  const joined = view.source.chapters[0].nodes[1];
  assert.deepEqual(joined.parts.map(p=>p.page),[2,3]);
  assert.equal(view.cardFor.get(3),2);
  assert.equal(view.state.rows[2].action,"合并短句");
  assert.equal(state.rows[2].action,"原短句");
});

test("captions, panel labels and angles retain anchors under the nearby citing paragraph", () => {
  const text=["A sufficiently long paragraph discusses a different topic entirely. No illustrations are included in this comparison.",
    "b","90°","Figure 2. Two views of the folded sample.",
    "We describe the two views of the sample in Figure 2. Their alignment isolates the folding angle."];
  const raw=text.map((text,i)=>({id:i+1,text,parts:[{page:4,rects:[[10,i*20,90,i*20+9]]}]}));
  const [chapter]=api.proseChapters([{title:"Appendix",name:"Appendix",nodes:raw}],[],raw);
  assert.deepEqual(chapter.nodes.map(p=>p.id),[1,5]);
  const host=chapter.nodes[1];
  assert.deepEqual(host.supplements.map(p=>p.id),[2,3,4]);
  assert.deepEqual(host.supplements[1].parts[0].rects,[[10,40,90,49]]);
  assert.equal(api.readingView({chapters:[chapter]}, {rows:{}}).cardFor.get(3),5);
});

test("untagged continuations span pages past running headers, preserving anchors and stopping at new sentences", () => {
  const lines=[[1,"Journal of folded tiles"],[1,"We compare the two folds by measuring the"],[2,"Journal of folded tiles"],
    [2,"angle between the opposite sides of a square. These values distinguish each direction."],[3,"Another group of tiles was painted before folding. This group served as the reference sample."]];
  const rows=lines.map(([page,text],i)=>({id:i+1,text,section:"Methods",parts:[{page,rects:[[2,4,10,20]]}]}));
  const [chapter]=api.proseChapters([{title:"Methods",name:"Methods",nodes:rows}],[],rows);
  assert.deepEqual(chapter.nodes.map(p=>p.id),[2,5]);
  assert.match(chapter.nodes[0].text,/measuring the angle between/);
  assert.deepEqual(chapter.nodes[0].parts.map(n=>n.page),[1,2]);
  assert.equal(chapter.nodes[0].groupKey,"2-4");
});

test("card sizes count prose lines across pages and exclude figure supplements",()=>{
  const para=lines=>({text:"Short.",parts:[{page:1,rects:Array.from({length:lines},(_,i)=>[0,i*12,80,i*12+8])}]});
  for (const [count,size] of [[1,"small"],[5,"small"],[6,"medium"],[11,"medium"],[12,"large"],[80,"large"]])
    assert.equal(api.cardSize({...para(count),supplements:[para(50)]}),size);
  assert.equal(api.cardSize({members:[para(5),para(7)]}),"large");
});

test("reference lists and standalone bibliographic records are skipped while cited prose and later appendices survive",()=>{
  const rows=["We measured tile folding as described by Doe et al. (2021).",
    "30. Rowan, K. et al. Measuring paper tiles. Synthetic Reports 4, 11–19 (2021).",
    "References and Notes","A wrapped bibliography line without its own number",
    "Appendix A: tile measurements","We compare the two types of folded tile in the following appendix.",
    "Publisher’s note: example notice."].map((text,i)=>({id:i+1,text}));
  api.skipBibliography(rows);
  assert.deepEqual(rows.filter(p=>p.skipGuide).map(p=>p.id),[2,3,4,7]);
});

test("same-paper retrieval finds a later definition, preserves source text and caps the prompt",()=>{
  const para=(id,text)=>({id,text,parts:[{page:id}]});
  const anchor=para(1,"The grid uses a special fold.");
  const target=para(9,"A different topic. ".repeat(30)+"The zeta-fold preserves the boundary angle.");
  const distractors=[2,3,4,5].map(id=>para(id,"The grid has a regular fold."));
  const source={chapters:[{nodes:[anchor,...distractors]},{nodes:[target,{...target,id:11,skipGuide:true}]}]};
  const hits=api.paperEvidence(source,[anchor],"What is a zeta-fold?");
  assert.equal(hits[0].id,9);
  assert.deepEqual(hits[0].pages,[9]);
  assert.ok(hits[0].text.includes("zeta-fold") && target.text.includes(hits[0].text));
  assert.ok(hits.length<=3 && hits.every(h=>h.text.length<=400 && ![1,11].includes(h.id)));
  assert.deepEqual(api.paperEvidence({chapters:[{nodes:[para(7,"Unrelated diagram.")]}]},[anchor],""),[]);
});

test("resolve bilingual display references separately from figure and citation numbers", () => {
  assert.deepEqual(api.equationNumbers("every term in (1), Fig. 1, 方程（2.3）与式1，Eq. (S4b) [12]"), ["1","2.3","s4b"]);
  assert.deepEqual(api.figureNumbers("Figure 1, 图2 和 Fig. 3a"), ["1","2","3a"]);
  const line = (u, rect) => ({u, rect, lineBreakAfter:true});
  const regions = api.equationRegions([
    line("f(x) = x²  (1)",[45,10,130,21]),
    line("（2）",[18,30,35,40]),line("x + y = z",[48,30,150,42]),
    line("See the expression in (3)",[30,80,140,90])
  ],5);
  assert.deepEqual(regions.map(r=>[r.id,r.pageIndex]),[["1",5],["2",5]]);
  assert.ok(regions[0].bbox[0]<45 && regions[0].bbox[1]<10 && regions[0].bbox[3]<30);
  assert.ok(regions[1].bbox[0]<18 && regions[1].bbox[2]>150);
});
