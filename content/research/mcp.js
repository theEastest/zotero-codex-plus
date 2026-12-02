(function (global) {
  "use strict";
  const route = "/codex/research/mcp";
  const protocolVersion = "2025-11-25";
  const tokenPref = "extensions.zotero.codexSidebar.researchMCPToken";

  async function contextFor(zotero, args) {
    const pane = zotero.getActiveZoteroPane();
    const libraryID = pane?.getSelectedLibraryID() || zotero.Libraries.userLibraryID;
    const key = args.item_key || args.annotation_key;
    if (!key) return { libraryID };
    const item = zotero.Items.getByLibraryAndKey(libraryID, key);
    if (!item || item.deleted) throw new Error("Unknown item in the selected library");
    let attachment;
    if (item.isAnnotation()) attachment = await zotero.Items.getAsync(item.parentID);
    else if (item.isPDFAttachment()) attachment = item;
    else {
      const files = (await zotero.Items.getAsync(item.getAttachments())).filter(file => file.isPDFAttachment());
      if (files.length !== 1) throw new Error("Supply the specific PDF attachment key. Available PDFs: " + files.map(f => f.key).join(", "));
      attachment = files[0];
    }
    if (!attachment?.isPDFAttachment()) throw new Error("This item has no PDF");
    return { libraryID, itemKey: key, attachmentID: attachment.id };
  }

  function endpoint(zotero, tools, version) {
    return class ResearchMCP {
      get supportedMethods() { return ["POST"]; }
      get supportedDataTypes() { return ["application/json"]; }
      async init({ headers, data }) {
        const token = zotero.Prefs.get(tokenPref, true);
        if (!token) return [404, "text/plain", ""];
        if (headers.origin || !/^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/iu.test(headers.host || "")) return [403, "text/plain", ""];
        if (headers.authorization !== "Bearer " + token) return [401, "text/plain", ""];
        const respond = (status, payload) => [status, "application/json", JSON.stringify({ jsonrpc: "2.0", id: data?.id ?? null, ...payload })];
        if (data?.jsonrpc !== "2.0" || typeof data.method !== "string") return respond(400, { error: { code: -32600, message: "Invalid request" } });
        if (headers["mcp-protocol-version"] && headers["mcp-protocol-version"] !== protocolVersion) {
          return respond(400, { error: { code: -32602, message: "Unsupported protocol version" } });
        }
        if (data.id === undefined) return [202, "text/plain", ""];
        switch (data.method) {
          case "initialize": return respond(200, { result: { protocolVersion, capabilities: { tools: {} },
            serverInfo: { name: "zotero-codex-research", version } } });
          case "ping": return respond(200, { result: {} });
          case "tools/list": return respond(200, { result: { tools: tools.definitions.map(({name, description, inputSchema}) =>
            ({name, description, inputSchema})) } });
          case "tools/call": {
            const name = data.params?.name, args = data.params?.arguments || {};
            if (!tools.definitions.some(tool => tool.name === name)) return respond(200, { error: { code: -32602, message: "Unknown tool" } });
            try {
              const result = await tools.call(name, args, await contextFor(zotero, args));
              return respond(200, { result: { content: [{ type: "text", text: JSON.stringify(result) }] } });
            }
            catch (error) { return respond(200, { result: { isError: true, content: [{ type: "text", text: error.message }] } }); }
          }
          default: return respond(200, { error: { code: -32601, message: "Unknown method" } });
        }
      }
    };
  }
  const modules = global.ZoteroCodexModules ||= {};
  modules.ResearchMCP = {
    start(zotero, version) { zotero.Server.Endpoints[route] = endpoint(zotero, modules.ResearchTools, version); },
    stop(zotero) { delete zotero.Server.Endpoints[route]; },
  };
  if (typeof module !== "undefined") module.exports = { endpoint, contextFor };
})(globalThis);
