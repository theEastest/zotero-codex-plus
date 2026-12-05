const test = require("node:test");
const assert = require("node:assert/strict");
const models = require("../content/research/models.js");
require("../content/research/annotations.js");
const guide = require("../content/research/guide.js");

test("both model roles accept provider-specific custom IDs and return cited synthesis", async () => {
  const choices = { primary: { provider: "gemini", model: "custom-a" }, review: { provider: "codex", model: "custom-b" } };
  const calls = [];
  const result = await models.runModels(choices, "Return claims", { pages: [1] }, async (choice, prompt) => {
    calls.push({ choice, prompt });
    return ["draft", "check", "final"][calls.length - 1];
  });
  assert.deepEqual(calls.map(c => c.choice), [choices.primary, choices.review, choices.primary]);
  assert.ok(calls.every(c => c.prompt.includes('"pages":[1]')));
  assert.ok(calls[2].prompt.includes('"draft","check"'));
  assert.deepEqual(result, { answer: "final", review: "check" });
  for (const choice of Object.values(choices)) assert.ok(models.cliArguments(choice.provider, choice.model).includes(choice.model));
});

test("disabled review issues one request and unavailable review preserves primary response", async () => {
  let calls = 0;
  const run = async choice => { calls++; if (choice === "bad") throw new Error("quota"); return "ok"; };
  assert.equal((await models.runModels({ primary: "ok" }, "task", {}, run)).answer, "ok");
  assert.equal(calls, 1);
  assert.deepEqual(await models.runModels({ primary: "ok", review: "bad" }, "task", {}, run),
    { answer: "ok", review: "", reviewError: "quota" });
  assert.equal(models.parseResponse("gemini", '{"status":"SUCCESS","response":"回答"}'), "回答");
  assert.equal(models.parseResponse("codex", '{"type":"item.completed","item":{"type":"agent_message","text":"回答"}}'), "回答");
});

test("guide validates source fields and separates evidence, mindmap and questions", () => {
  const row = { page: 2, section: "§2", text: "甲<乙", quote_text: "一小段" };
  const data = { increment: [row], assumptions: [], architecture: [], limitations: [], mindmap: "mindmap\n  root",
    questions: [row, row] };
  const { html, annotations } = guide.buildGuide(data);
  assert.match(html, /甲&lt;乙/u);
  assert.ok(html.indexOf("PDF p.2") < html.indexOf("mindmap"));
  assert.deepEqual(annotations.map(a => a.color), ["#ffd400", "#a28ae5", "#a28ae5"]);
  assert.throws(() => guide.buildGuide({ ...data, questions: [row] }));
  assert.throws(() => guide.buildGuide({ ...data, increment: [{ ...row, section: "" }] }));
});

test("CLI activity reports split retry events, safe reasons and hanging-pipe timeout", async t => {
  const calls=[], model={provider:"codex",model:"fixture"}, manager={getPreference:()=>""};
  const stream=chunks=>({readString:async()=>chunks.shift() || ""});
  let expire;
  const timer=global.setTimeout;
  t.mock.method(global,"setTimeout",(fn,ms,...args)=>ms===620000 ? (expire=fn,0) : timer(fn,ms,...args));
  const fixture={stdout:stream(['{"type":"error","message":"Recon','necting 1/3"}\n']),
    stderr:stream(["connection refused at https://private.example/?token=secret\n"]),
    stdin:{write:async()=>{},close:async()=>{}},wait:async()=>({exitCode:1}),kill:()=>{}};
  const stubs={ChromeUtils:{importESModule:()=>({Subprocess:{call:async()=>fixture}})},
    PathUtils:{join:()=>""},Zotero:{DataDirectory:{dir:""}},IOUtils:{makeDirectory:async()=>{}}};
  for (const [k,v] of Object.entries(stubs)){const old=global[k];global[k]=v;t.after(()=>{global[k]=old;});}
  const modules=global.ZoteroCodexModules;
  const oldSettings=modules.RuntimeSettings,oldClient=modules.CodexClient;
  modules.RuntimeSettings={read:()=>({}),environment:()=>({})};modules.CodexClient={resolveCodexPath:async()=>"fixture"};
  t.after(()=>{modules.RuntimeSettings=oldSettings;modules.CodexClient=oldClient;});
  const listener=id=>calls.push([...models.activities.get(id)].at(-1).phase);
  models.activityListeners.add(listener);t.after(()=>models.activityListeners.delete(listener));
  await assert.rejects(models.infer(manager,model,"private prompt",42),{message:"codex CLI 退出（1） · 连接被拒绝，请检查代理及服务地址"});
  assert.ok(calls.includes("正在重连"));
  assert.doesNotMatch(JSON.stringify(calls),/private|secret/);
  expire=null;
  fixture.wait=()=>new Promise(()=>{});
  const pending=models.infer(manager,model,"private",42);
  await new Promise(resolve=>setImmediate(resolve));expire();
  await assert.rejects(pending,/已超时/);
  assert.equal([...models.activities.get(42)][0].done,true);
});
