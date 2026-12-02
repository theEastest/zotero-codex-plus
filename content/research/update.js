(function (global) {
  "use strict";
  const modules=global.ZoteroCodexModules;
  function mount(root,id,version,busy,service) {
    const doc=root.ownerDocument, section=root.querySelector(".zcs-plugin-update");
    if (!section || section.dataset.ready) return;
    section.dataset.ready="true";
    const zh=modules.Localization.effectiveLocale().startsWith("zh");
    const t=(cn,en)=>zh?cn:en;
    const [label,button,status]=section.children;
    label.textContent=t("插件版本 ","Plugin version ")+version;
    const check=t("检查更新","Check for updates");
    button.textContent=check;
    let pending=null;
    const inUse=()=>busy() || modules.ParagraphGraph.busy || modules.ResearchModels.busy || modules.ResearchGuide?.busy;
    button.onclick=async()=>{
      button.disabled=true;
      try {
        if (pending) {
          if (inUse())
            throw Error(t("请在当前分析结束后安装。","Wait until the current analysis finishes before installing."));
          status.textContent=t("正在安装…","Installing…");
          await pending.install();
          pending=null;
          status.textContent=t("更新已安装。","Update installed.");
          button.textContent=check;
          return;
        }
        const manager=service || global.ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs").AddonManager;
        status.textContent=t("正在检查…","Checking…");
        const addon=await manager.getAddonByID(id);
        await new Promise((resolve,reject)=>{
          Promise.resolve(addon.findUpdates({
            onUpdateAvailable(_addon,install) { pending=install; },
            onUpdateFinished(_addon,result) { if (result) reject(Error(t("更新检查失败，请检查网络后重试。","Update check failed. Check the connection and retry."))); else resolve(); }
          },manager.UPDATE_WHEN_USER_REQUESTED)).catch(reject);
        });
        status.textContent=pending ? t("可更新到 ","Available version ")+pending.version : t("已是最新版本。","Up to date.");
        if (pending) button.textContent=t("安装更新","Install update");
      } catch (error) {
        if (pending && !inUse()) {
          pending=null;
          button.textContent=check;
        }
        status.textContent=error.message;
      } finally {button.disabled=false;}
    };
  }
  modules.PluginUpdate={mount};
})(globalThis);
