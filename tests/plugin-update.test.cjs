const test=require("node:test");
const assert=require("node:assert/strict");
const modules=global.ZoteroCodexModules={
  Localization:{effectiveLocale:()=>"zh-CN"}, ParagraphGraph:{busy:false}, ResearchModels:{busy:false}
};
require("../content/research/update.js");
test("manual update checks separately, defers installation while research runs, and retries failures",async()=>{
  const section={children:[{},{},{}],dataset:{}};
  const [version,button,status]=section.children;
  let installs=0,checkCount=0;
  const installer={version:"2.0",install:async()=>{installs++;}};
  const service={UPDATE_WHEN_USER_REQUESTED:1,getAddonByID:async id=>{
    assert.equal(id,"fixture");
    return {findUpdates(listener,reason){
      assert.equal(reason,1);
      checkCount++;
      if (checkCount===3) listener.onUpdateAvailable({},installer);
      listener.onUpdateFinished({},checkCount===1 ? -1 : 0);
    }};
  }};
  modules.PluginUpdate.mount({querySelector:()=>section},"fixture","1.0",()=>false,service);
  assert.match(version.textContent,/1.0/);
  await button.onclick();
  assert.match(status.textContent,/失败/);
  await button.onclick();
  assert.match(status.textContent,/最新版本/);
  await button.onclick();
  assert.equal(installs,0);
  assert.match(status.textContent,/2.0/);
  modules.ParagraphGraph.busy=true;
  await button.onclick();
  assert.equal(installs,0);
  assert.match(status.textContent,/分析结束/);
  modules.ParagraphGraph.busy=false;
  await button.onclick();
  assert.equal(installs,1);
});
