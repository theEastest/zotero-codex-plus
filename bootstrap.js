var ZoteroCodexPlugin;

function log(message, error) {
  Zotero.debug(`Codex for Zotero: ${message}`);
  if (error) Zotero.logError(error);
}

function install({ version }) {
  log(`Installed ${version}`);
}

var mapChrome;
async function startup({ id, version, rootURI }) {
  const registrar=Cc["@mozilla.org/addons/addon-manager-startup;1"].getService(Ci.amIAddonManagerStartup);
  mapChrome=registrar.registerChrome(Services.io.newURI(rootURI+"manifest.json"),
    [["content","zotero-codex-map","content/"]]);
  await Zotero.uiReadyPromise;

  for (const script of [
    "content/interactive-ui.js",
    "content/interactive-frame.js",
    "content/protocol.js",
    "content/runtime-settings.js",
    "content/codex-client.js",
    "content/localization.js",
    "content/diagram-frame.js",
    "content/preferences.js",
    "content/vendor/katex/katex.min.js",
    "content/markdown.js",
    "content/vendor/pdf-lib/pdf-lib.min.js",
    "content/research/annotations.js",
    "content/research/pdf-export.js",
    "content/research/library.js",
    "content/research/models.js",
    "content/research/guide.js",
    "content/research/paragraph-graph.js",
    "content/research/paragraph-panel.js",
    "content/research/tools.js",
    "content/research/mcp.js",
    "content/research/panel.js",
    "content/research/update.js",
    "content/sidebar.js",
    "content/main.js",
  ]) {
    Services.scriptloader.loadSubScript(rootURI + script);
  }

  await ZoteroCodexPlugin.init({ id, version, rootURI });
  ZoteroCodexPlugin.addToAllWindows();
  globalThis.ZoteroCodexModules.ResearchMCP.start(Zotero, version);
}

function onMainWindowLoad({ window }) {
  ZoteroCodexPlugin?.addToWindow(window);
}

function onMainWindowUnload({ window }) {
  ZoteroCodexPlugin?.removeFromWindow(window);
}

async function shutdown() {
  try {
    globalThis.ZoteroCodexModules?.ResearchMCP?.stop(Zotero);
    await ZoteroCodexPlugin?.shutdown();
  }
  catch (error) {
    log("Shutdown failed", error);
  }
  mapChrome?.destruct();
  mapChrome=null;
  ZoteroCodexPlugin = undefined;
}

function uninstall({ version }) {
  log(`Uninstalled ${version}`);
}
