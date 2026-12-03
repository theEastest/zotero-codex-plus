import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import net from "node:net";
import { randomBytes } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { PDFDocument, PDFName, PDFString, rgb } from "pdf-lib";

const root = path.resolve(import.meta.dirname, "..");
const fixtures = path.join(root, "tests/fixtures/research");
const executable = process.env.ZOTERO_BIN;
assert.ok(process.platform === "win32" && executable, "Set ZOTERO_BIN to the Windows Zotero 10 executable");
await fs.access(executable);
function check(command, args, options = {}) {
  const result = spawnSync(command, args, { cwd: root, windowsHide: true, encoding: "utf8", ...options });
  assert.equal(result.status, 0, result.error?.message || result.stderr || result.stdout);
}
check(process.execPath, ["scripts/build.mjs"]);
const output = path.join(root, "output/verification");
await fs.mkdir(output, { recursive: true });
const run = await fs.mkdtemp(path.join(output, "research-"));
const scratch = path.join(run, "scratch");
const profile = path.join(scratch, "profile");
const extension = path.join(profile, "extensions/codex-sidebar@zotero.local.xpi");
const stage = path.join(scratch, "test-build");
for (const directory of [
  path.dirname(extension),
  stage,
  ...["data", "runtime", "work"].map((s) => path.join(scratch, s)),
]) {
  await fs.mkdir(directory, { recursive: true });
}

if (process.env.BETTER_NOTES_XPI) {
  await fs.copyFile(
    process.env.BETTER_NOTES_XPI,
    path.join(profile, "extensions/Knowledge4Zotero@windingwind.com.xpi"),
  );
}
const scoped = (name) => path.join(scratch, name);
const compiler = path.join(process.env.WINDIR, "Microsoft.NET/Framework64/v4.0.30319/csc.exe");
check(compiler, ["/nologo", "/r:System.Web.Extensions.dll", "/out:" + scoped("codex.exe"), path.join(fixtures, "FixtureCLI.cs")]);
await fs.copyFile(scoped("codex.exe"), scoped("agy.exe"));
const { version } = JSON.parse(await fs.readFile(path.join(root, "manifest.json")));
check("tar.exe", ["-xf", path.join(root, "dist", "zotero-codex-sidebar-" + version + ".xpi"), "-C", stage]);
const bootstrap = path.join(stage, "bootstrap.js");
const source = await fs.readFile(bootstrap, "utf8");
const start = "  ZoteroCodexPlugin.addToAllWindows();";
assert.ok(source.includes(start));
await fs.writeFile(
  bootstrap,
  source.replace(start, start + "\n  void runResearchFixture();") +
    (await fs.readFile(path.join(fixtures, "native-run.js"), "utf8")),
);
check("tar.exe", ["--format", "zip", "-cf", extension, ...(await fs.readdir(stage))], { cwd: stage });

const socket = net.createServer();
await new Promise((resolve) => socket.listen(0, "127.0.0.1", resolve));
const port = socket.address().port;
await new Promise((resolve) => socket.close(resolve));
const prefs = {
  "research.fixture.root": scratch,
  "research.fixture.betterNotes": Boolean(process.env.BETTER_NOTES_XPI),
  "extensions.autoDisableScopes": 0,
  "extensions.enabledScopes": 15,
  "extensions.zotero.useDataDir": true,
  "extensions.zotero.dataDir": scoped("data"),
  "extensions.zotero.firstRun2": false,
  "extensions.zotero.firstRunGuidance": false,
  "extensions.zotero.automaticScraperUpdates": false,
  "extensions.zotero.sync.autoSync": false,
  "extensions.zotero.httpServer.enabled": true,
  "extensions.zotero.httpServer.port": port,
  "extensions.zotero.codexSidebar.researchMCPToken": randomBytes(32).toString("hex"),
  "extensions.update.enabled": false,
  "app.update.auto": false,
  "extensions.zotero.codexSidebar.codexHome": scoped("runtime"),
  "extensions.zotero.codexSidebar.workingDirectory": scoped("work"),
  "extensions.zotero.codexSidebar.codexPath": scoped("codex.exe"),
  "extensions.zotero.codexSidebar.researchGeminiPath": scoped("agy.exe"),
};
await fs.writeFile(
  path.join(profile, "user.js"),
  Object.entries(prefs)
    .map(([k, v]) => "user_pref(" + JSON.stringify(k) + "," + JSON.stringify(v) + ");")
    .join("\n"),
);
const fixture = await PDFDocument.create();
fixture.addPage().drawText("We measure the paper folds using a grid. We compare each side.",{x:80,y:650,size:15});
const method = fixture.addPage();
const lines = [
  "2 Method",
  "We use a paper square to measure each fold. It has a grid.",
  "In the first trial the next step is simple. Folding adds one lay-",
  "er.",
  "The second fold is optional. Each corner stays on the same square grid.",
  "The first fold is fixed. See Figure 1. We compare both sides of each tile.",
];
lines.forEach((line, i) => method.drawText(line, { x: 80, y: 700 - i * 24, size: 15 }));
method.drawRectangle({x:100,y:350,width:80,height:50,color:rgb(0.2,0.6,0.5)});
const ctx = fixture.context, tree = ctx.nextRef();
const figure = ctx.register(ctx.obj({Type:"StructElem", S:"Figure", P:tree, Pg:method.ref,
  K:0, Alt:PDFString.of("Figure 1. Fold area"), A:{O:"Layout",BBox:[100,350,180,400]}}));
ctx.assign(tree,ctx.obj({Type:"StructTreeRoot",K:[figure],ParentTree:{Nums:[0,[figure]]}}));
fixture.catalog.set(PDFName.of("StructTreeRoot"),tree);
method.node.set(PDFName.of("StructParents"),ctx.obj(0));
await fs.writeFile(scoped("fixture.pdf"), await fixture.save());
const splitPaper=await PDFDocument.create();
const left=splitPaper.addPage(), right=splitPaper.addPage();
left.drawText("We test the folded tiles by comparing the angle between",{x:75,y:100,size:12});
right.drawText("each pair of opposite sides in Figure 2. The grid provides the same reference for every pair.",{x:75,y:700,size:12});
right.drawText("b",{x:120,y:460,size:12});
right.drawText("90°",{x:180,y:450,size:12});
right.drawText("Figure 2. Angle between the folded sides.",{x:75,y:370,size:12});
await fs.writeFile(scoped("split-paper.pdf"),await splitPaper.save());
if (process.env.RESEARCH_EQUATION_PDF) await fs.copyFile(process.env.RESEARCH_EQUATION_PDF, scoped("equation-paper.pdf"));
function launchFixture() {
  const app = spawn(executable, ["--new-instance", "--profile", profile], {
    windowsHide: true,
    stdio: "ignore",
    env: { ...process.env, MOZ_NO_REMOTE: "1" },
  });
  app.on("error", (error) => console.error(error.message));
}
launchFixture();
let report;
for (let i = 0; i < 120; i++) {
  await delay(1000);
  try {
    report = JSON.parse(await fs.readFile(scoped("state.json")));
  } catch (error) {
    if (error.code !== "ENOENT" && !(error instanceof SyntaxError)) throw error;
  }
  if (report?.done || report?.error) break;
}
assert.ok(report?.done, report?.error || "Timed out at " + report?.step);
assert.ok(report.sidebar && report.readerEdited && report.repeat.existed);
assert.equal(report.tools.length, 10);
if (process.env.BETTER_NOTES_XPI) assert.equal(report.betterNotes, true);
assert.ok(report.note.includes("mindmap") && report.note.includes("独立复核"));
const embedded = await PDFDocument.load(await fs.readFile(scoped("embedded.pdf")));
const objects = embedded
  .getPage(1)
  .node.Annots()
  .asArray()
  .map((ref) => embedded.context.lookup(ref));
const highlights = objects.filter((obj) => obj.get(PDFName.of("Subtype")).toString() === "/Highlight");
assert.equal(highlights.length, 4);
assert.deepEqual(
  new Set(report.threads.map((row) => row.color)),
  new Set(["#ffd400", "#a28ae5", "#2ea8e5", "#5fb236"]),
);
for (const row of report.threads) {
  const obj = highlights.find(
    (a) => a.get(PDFName.of("Contents")).decodeText().replace(/\r\n?/gu, "\n") === row.comment,
  );
  assert.ok(obj && obj.get(PDFName.of("Popup")) && obj.get(PDFName.of("QuadPoints")));
}
const flat = await PDFDocument.load(await fs.readFile(scoped("flattened.pdf")));
assert.ok(flat.getPageCount() > fixture.getPageCount());
assert.ok(embedded.getPageCount() > fixture.getPageCount());
assert.ok(
  report.threads.find((row) => row.quote_text === "Folding adds one layer.").position.rects.length === 2,
);
assert.equal(flat.getPage(1).node.Annots()?.size() || 0, 0);
for (const file of ["embedded.pdf", "flattened.pdf", "state.json", "sidebar.png", "reader.png", "paragraphs.png", "expanded-chapter.png", "whole-paper.png"])
  await fs.copyFile(scoped(file), path.join(run, file));
// Reopen the same disposable Zotero profile to exercise saved model choices.
async function waitForShutdown() {
  for (let i=0;i<120;i++) {
    try {
      const lock=await fs.open(path.join(profile,"parent.lock"),"r+");
      await lock.close();
      return;
    } catch (error) {
      if (error.code==="ENOENT") return;
      if (!["EBUSY","EPERM","EACCES"].includes(error.code)) throw error;
    }
    await delay(250);
  }
  throw Error("Isolated Zotero profile still open");
}
await waitForShutdown();
await fs.writeFile(scoped("check-restart"),"1");
launchFixture();
let restored;
for (let i=0;i<90 && !restored;i++) {
  await delay(500);
  try { restored=JSON.parse(await fs.readFile(scoped("restarted.json"))); }
  catch (error) { if (error.code!=="ENOENT" && !(error instanceof SyntaxError)) throw error; }
}
assert.equal(restored?.ok,true,"Research model choices after restarting Zotero");
await waitForShutdown();
console.log("Native research workflow passed. Synthetic evidence in " + path.relative(root, run));
// The launcher can exit before the application on Windows. The fixture asks Zotero to quit;
// wait for SQLite to release its locks before removing the disposable profile.
assert.equal(path.dirname(await fs.realpath(scratch)), await fs.realpath(run));
assert.equal(path.dirname(await fs.realpath(run)), await fs.realpath(output));
await fs.rm(scratch, { recursive: true, force: true, maxRetries: 40, retryDelay: 200 });
