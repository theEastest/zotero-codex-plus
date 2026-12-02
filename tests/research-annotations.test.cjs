const test = require("node:test");
const assert = require("node:assert/strict");
const { locateQuote, createAnnotations, appendReply, listThreads, colors } = require("../content/research/annotations.js");

function glyphs(lines) {
  return lines.flatMap((line, y) => Array.from(line, (c, x) => ({
    c, rect: [x, 100 - y * 10, x + 1, 108 - y * 10], lineBreakAfter: x === line.length - 1,
  })));
}

test("physical page and line rectangles include only matching glyphs", () => {
  const chars = glyphs(["A pre-", "fix 中文。"]);
  assert.deepEqual(locateQuote(chars, 2, "prefix 中文").position, {
    pageIndex: 1, rects: [[2, 100, 6, 108], [0, 90, 6, 98]],
  });
  assert.deepEqual(locateQuote(chars, 2, "pre-fix").position.rects, [[2, 100, 6, 108], [0, 90, 3, 98]]);
  assert.throws(() => locateQuote(glyphs(["甲乙 甲乙"]), 1, "甲乙"), /Ambiguous/);
  assert.throws(() => locateQuote(chars, 1, "结果"), /missing/);
  assert.equal(locateQuote(glyphs(["ﬁnal"]), 1, "final").offset, 0);
});

test("annotation batch validates before writing, retries and appends without losing user edits", async () => {
  const items = [];
  const attachment = { key: "ATT", id: 10, libraryID: 1, getAnnotations: () => items };
  const host = {
    DB: { executeTransaction: run => run() },
    Items: { getByLibraryAndKey: (_libraryID, key) => items.find(item => item.key === key) },
    Item: class {
      dateModified = "2026-01-02 03:04:05";
      isAnnotation() { return true; }
      async save() {
        if (!this.key) { this.key = String(items.length + 1); items.push(this); }
      }
    },
  };
  const readPage = async () => ({ chars: glyphs(["甲乙丙丁"]), label: "iv" });
  const spec = { page: 1, quote_text: "乙丙", color: colors.question, comment: "[AI] 为何取中段？" };
  await assert.rejects(createAnnotations(host, attachment, [spec, { ...spec, quote_text: "戊" }], readPage), /missing/);
  assert.equal(items.length, 0);
  for (let n = 0; n < 2; n++) assert.deepEqual(await createAnnotations(host, attachment, [spec], readPage), ["1"]);
  items[0].annotationComment += "\n[User] 保留中段。";
  const request = { annotation_key: "1", append_text: "请与末段比较。", new_color: colors.reply };
  await assert.rejects(appendReply(host, attachment, { ...request, expected_comment: spec.comment }), /changed/);
  await appendReply(host, attachment, request);
  await appendReply(host, attachment, request);
  const [thread] = listThreads(attachment, { since_timestamp: "2026-01-02T03:04:05Z", filter_color: colors.reply });
  assert.equal(thread.comment, "[AI] 为何取中段？\n[User] 保留中段。\n\n[AI] 请与末段比较。");
  assert.equal(thread.page_label, "iv");
  assert.equal(listThreads(attachment, { filter_color: colors.user }).length, 0);
});

test("a missing quote on physical page ten preserves a verified sibling and the next batch", async t=>{
  const guide=require("../content/research/guide.js");
  require("../content/research/models.js");
  const items=[];
  t.mock.method(global.ZoteroCodexModules.ResearchModels,"runModels",async (_choices,_instruction,{pages})=>{
    const annotations=pages.flatMap(({page,passages})=>{
      const base={page,section:"Methods",text:"The grid sets the reference."};
      const valid={...base,passage_id:passages[0].id};
      return page===10 ? [{...base,quote_text:"This sentence is absent."},valid] : page===13 ? [valid] : [];
    });
    return {answer:JSON.stringify({annotations})};
  });
  const previous=global.Zotero;
  t.after(()=>{global.Zotero=previous;});
  global.Zotero={DB:{executeTransaction:fn=>fn()},Items:{getByLibraryAndKey:(_,key)=>items.find(i=>i.key===key)},
    Item:class {
      dateModified="2026-01-02 03:04:05";
      addTag(tag){this.tag=tag;}
      hasTag(tag){return this.tag===tag;}
      async save(){this.key=String(items.length+1);items.push(this);}
    }};
  const text="A fold follows the grid.";
  const result=await guide.execute("keyPassages",{attachment:{id:10,key:"fixture",libraryID:1,getAnnotations:()=>items},
    source:{count:13,text:async()=>text,readPage:async()=>({chars:glyphs([text])})},
    manager:{getPreference:()=>"",setPreference(){}},ensureCurrent(){},language:"zh"});
  assert.match(result,/新增 2 条/);
  assert.match(result,/第 10 页 1 条/);
  assert.deepEqual(items.map(i=>JSON.parse(i.annotationPosition).pageIndex),[9,12]);
});
