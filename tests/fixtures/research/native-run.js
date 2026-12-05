async function runResearchFixture() {
  const root = Services.prefs.getStringPref("research.fixture.root");
  const path = (name) => PathUtils.join(root, name);
  async function state(value) {
    await IOUtils.writeJSON(path("state.json"), value);
  }
  const report = {};
  try {
    const M = globalThis.ZoteroCodexModules;
    const win = Zotero.getMainWindow();
    if (await IOUtils.exists(path("check-restart"))) {
      const choices=M.ResearchModels.choices(ZoteroCodexPlugin.sidebar,"node");
      const ok=choices.primary.provider==="gemini" && choices.primary.model==="fixture-node" &&
        choices.primary.effort==="low" && choices.review?.model==="fixture-review";
      await IOUtils.writeJSON(path("restarted.json"),{ok});
      return;
    }
    await state({ step: "library" });
    const lib = Zotero.Libraries.userLibraryID;
    const waitFor = async (fn, label) => {
      for (let i = 0; i < 120; i++) {
        const value = fn();
        if (value) return value;
        await Zotero.Promise.delay(150);
      }
      throw Error("Timeout: " + label);
    };
    await waitFor(
      () => win.ZoteroPane.itemsView && win.ZoteroPane.collectionsView?.itemTreeView,
      "library initialized",
    );
    async function openPanel() {
      const paneButton = await waitFor(
        () => win.document.querySelector('#zotero-view-item-sidenav [data-pane*="codex-sidebar"]'),
        "sidenav",
      );
      paneButton.dispatchEvent(new win.MouseEvent("click", { bubbles: true, button: 0, detail: 1 }));
      const panel = await waitFor(
        () => win.document.querySelector("#zotero-item-pane .zcs-research"),
        "sidebar research controls",
      );
      const entries = [...panel.querySelectorAll(".zcs-research-nav button")];
      if (entries.length!==4 || entries[3].textContent!=="自动批注" || entries.some(b=>Math.abs(b.getBoundingClientRect().top-entries[0].getBoundingClientRect().top)>1))
        throw Error("Research entry buttons do not share a row");
      if (panel.querySelector(".zcs-research-nav button").getAttribute("aria-expanded")!=="true") panel.querySelector(".zcs-research-nav button").click();
      return panel;
    }
    const seed = new Zotero.Item("journalArticle");
    seed.setField("title", "Synthetic library entry");
    await seed.saveTx();
    if (await IOUtils.exists(path("equation-paper.pdf"))) {
      const pdf = await Zotero.Attachments.importFromFile({file:path("equation-paper.pdf"),parentItemID:seed.id});
      const source = await M.ParagraphGraph.sourceFor(pdf);
      const images = await M.ParagraphGraph.figureImages(null,pdf,source,{text:"every term in (1)"});
      await IOUtils.writeJSON(path("equation-check.json"), images.map(({page,bbox,url})=>({page,bbox,bytes:url.length})));
      if (!images.some(image=>image.page===1 && image.url)) throw Error("Missing cross-page crop for equation (1)");
    }
    await win.ZoteroPane.selectItem(seed.id);
    const discoveryPanel = await openPanel();
    const settingsEntry=discoveryPanel.querySelector(".zcs-research-nav button");
    settingsEntry.click();
    if ([...discoveryPanel.querySelectorAll(".zcs-research-nav button")].some(b=>b.getAttribute("aria-expanded")!=="false") ||
      !discoveryPanel.querySelector(".zcs-research-settings").hidden || !discoveryPanel.querySelector(".zcs-research-discovery").hidden)
      throw Error("Research controls should collapse to four buttons");

    const row = {
      paperId: "fixture-grid",
      title: "Imaginary tile folding",
      authors: [{ name: "Example Author" }],
      abstract: "Synthetic fixture",
      fieldsOfStudy: ["Example geometry"],
      openAccessPdf: { url: "https://fixture.invalid/grid.pdf" },
      publicationDate: "2026-01-02",
    };
    // Replace external discovery and PDF download only within this disposable app profile.
    const request = Zotero.HTTP.request,
      download = Zotero.HTTP.download;
    Zotero.HTTP.request = async function (method, url, ...args) {
      if (String(url).startsWith("https://api.semanticscholar.org/graph/v1/paper/search/bulk?"))
        return { response: { data: [row] } };
      return request.call(this, method, url, ...args);
    };
    Zotero.HTTP.download = async function (url, target, ...args) {
      if (url === row.openAccessPdf.url) return IOUtils.copy(path("fixture.pdf"), target);
      return download.call(this, url, target, ...args);
    };
    let saved;
    try {
      const discovery = discoveryPanel.querySelector(".zcs-research-discovery");
      discoveryPanel.querySelectorAll(".zcs-research-nav button")[1].click();
      await waitFor(() => discovery.querySelectorAll("select")[1].options.length, "destination collections");
      discovery.querySelector("input").value = "Imaginary tile";
      discovery.querySelector("select").value = "s2";
      const search = discovery.querySelector("button");
      search.click();
      const add = await waitFor(() => discovery.querySelector("article button"), "paper search result");
      add.click();
      await waitFor(() => !!discoveryPanel.querySelector(":scope > output").textContent, "paper import");
      const [found] = await M.ResearchLibrary.search({ query: "Imaginary tile", source: "s2" }, lib);
      if (!found.exists)
        throw Error("Sidebar import failed: " + discoveryPanel.querySelector(":scope > output").textContent);
      saved = { item_key: found.item_key };
      const matches = await rpc("tools/call", {
        name: "search_new_papers",
        arguments: { query: "Imaginary tile", source: "s2" },
      });
      if (!JSON.parse(matches.content[0].text)[0].exists) throw Error("MCP did not see the imported paper");
      const imported = await rpc("tools/call", {
        name: "import_paper_to_zotero",
        arguments: { paper_id: found.paper_id },
      });
      report.repeat = JSON.parse(imported.content[0].text);
    } finally {
      Zotero.HTTP.request = request;
      Zotero.HTTP.download = download;
    }
    const parent = Zotero.Items.getByLibraryAndKey(lib, saved.item_key);
    if (parent.getAttachments().length !== 1) throw Error("Duplicate PDF");
    const attachment = await Zotero.Items.getAsync(parent.getAttachments()[0]);
    await state({ step: "guide" });
    const claim = {
      page: 2,
      section: "2 Method",
      text: "方法增加一层。",
      quote_text: "Folding adds one layer.",
    };
    const question = {
      page: 2,
      section: "2 Method",
      text: "为什么折叠？",
      quote_text: "The second fold is optional.",
    };
    await win.ZoteroPane.selectItem(parent.id);
    const panel = await openPanel();
    const buttons = [...panel.querySelectorAll("button")];
    const guideButton = buttons.find((b) => /导读并批注|Read and annotate/.test(b.textContent));
    const discussButton = buttons.find((b) => /继续讨论|Continue discussion/.test(b.textContent));
    const output = panel.querySelector(":scope > output");
    async function snapshot(name) {
      const bitmap = await win.browsingContext.currentWindowGlobal.drawSnapshot(null, 1, "white");
      const canvas = win.document.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      canvas.getContext("2d").drawImage(bitmap, 0, 0);
      bitmap.close();
      const png = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
      await IOUtils.write(path(name), new Uint8Array(await png.arrayBuffer()));
    }
    const featurePicker = panel.querySelector('select[aria-label="配置哪项功能的模型"], select[aria-label="Configure models for"]');
    for (const feature of ["guide", "node", "discuss", "graph", ""]) {
      featurePicker.value = feature;
      featurePicker.dispatchEvent(new win.Event("change"));
      const primary = panel.querySelector('[data-role="Primary"]').parentElement;
      const expectedModel = feature === "node" ? "gpt-6.1-sol" : "gpt-6.2-astra";
      if (primary.querySelector("input").value !== expectedModel || primary.querySelectorAll("select")[2].value !== "medium")
        throw Error("Incorrect sidebar research default for " + feature);
    }
    const cardProvider=panel.querySelector('[data-role="Card"]');
    cardProvider.value="gemini";
    cardProvider.dispatchEvent(new win.Event("change",{bubbles:true}));
    const [,cardModels,cardEffort]=cardProvider.parentElement.querySelectorAll("select");
    cardModels.dispatchEvent(new win.Event("focus"));
    await waitFor(()=>[...cardModels.options].some(o=>o.value==="fixture-node"),"Gemini CLI model catalog");
    cardModels.value="fixture-node";
    cardModels.dispatchEvent(new win.Event("change"));
    cardEffort.value="low";
    cardEffort.dispatchEvent(new win.Event("change"));
    const cardChoice=M.ResearchModels.choices(ZoteroCodexPlugin.sidebar,"node").primary;
    if (cardChoice.model!=="fixture-node" || cardChoice.effort!=="low" || cardChoice.provider!=="gemini") throw Error("Card role settings");
    const selects = [...panel.querySelectorAll("select[data-role]")];
    for (const [index, provider, model] of [
      [0, "gemini", "fixture-primary"],
      [1, "codex", "fixture-review"],
    ]) {
      const sel = selects[index],
        input = sel.parentElement.querySelector("input");
      sel.value = provider;
      sel.dispatchEvent(new win.Event("change"));
      const picker = sel.parentElement.querySelectorAll("select")[1];
      picker.dispatchEvent(new win.Event("focus"));
      await waitFor(()=>[...picker.options].some(o=>o.value===model),"research model list for "+provider);
      picker.value=model;
      picker.dispatchEvent(new win.Event("change"));
      if (input.value!==model || !input.hidden) throw Error("Catalog selection not applied");
    }
    const storeAnswer = (answer) =>
      IOUtils.writeJSON(path("primary.json"), { status: "SUCCESS", response: JSON.stringify(answer) });
    await IOUtils.writeJSON(path("review.json"), {
      type: "item.completed",
      item: { type: "agent_message", text: "第 2 页的折叠原句支持这一结论。" },
    });
    await storeAnswer({
      increment: [claim],
      assumptions: [],
      architecture: [],
      limitations: [],
      mindmap: "mindmap\n  root((合成导读))\n    增加一层",
      questions: [question, { ...question, text: "对照如何设计？", quote_text: "The first fold is fixed." }],
    });
    await Zotero.Promise.delay(500);
    panel.scrollIntoView({ block: "center", behavior: "instant" });
    await Zotero.Promise.delay(600);
    await snapshot("sidebar.png");
    panel.querySelectorAll(".zcs-research-nav button")[3].click();
    if (guideButton.closest("[hidden]")) throw Error("Annotation actions hidden");
    guideButton.click();
    let map = await waitFor(() => M.ParagraphPanel.hosts.get(attachment.id)?.window?.document.querySelector(".zcs-paragraph-workspace"), "analysis opens independent window");
    if (map.getBoundingClientRect().width < 200) throw Error("Map is constrained to the sidebar");
    await waitFor(() => !guideButton.disabled, "guide complete");
    if (!parent.getNotes().length) throw Error("Sidebar guide: " + output.textContent);
    let threads = M.ResearchAnnotations.listThreads(attachment);
    report.annotations = threads.length;
    const guideNote = parent.getNotes().map(id=>Zotero.Items.get(id)).find(n=>n.getNote().includes("mindmap"));
    report.note = guideNote.getNote();
    if (Services.prefs.getBoolPref("research.fixture.betterNotes", false)) {
      const notes = await waitFor(() => Zotero.BetterNotes?.api?.note, "Better Notes API");
      const lines = await notes.getLinesInNote(guideNote);
      if (!lines.join("\n").includes("mindmap")) throw Error("Better Notes could not read the mindmap");
      report.betterNotes = true;
    }
    await waitFor(() => map.querySelector(".zcs-chapter-card"), "chapter overview");
    if (map.querySelector(".zcs-paragraph-title")) throw Error("Chapter overview initially mixed in paragraph nodes");
    const externalZoom=map.querySelector('[aria-label="画布缩放"]');
    const firstChapter=map.querySelector(".zcs-chapter-card").parentElement;
    async function expectAttachedEdge() {
      let coords;
      await waitFor(()=>{
        const path=map.querySelector(".zcs-paragraph-wires path[data-kind]");
        if (!path?.getAttribute("d")) return false;
        const pt=path.getPointAtLength(0).matrixTransform(path.getScreenCTM());
        const box=map.querySelector(".zcs-chapter-card")?.parentElement.getBoundingClientRect();
        if (!box) return false;
        coords=[pt.x,pt.y,box.right,box.top+box.height/2];
        return Math.abs(pt.x-box.right)<2 && Math.abs(pt.y-(box.top+box.height/2))<2;
      },"visible SVG endpoint at chapter card in detached window").catch(e=>{throw Error(e.message+" "+JSON.stringify([externalZoom.value,coords]));});
    }
    for (const z of ["0.75","1.25","1"]) {
      externalZoom.value=z;
      externalZoom.dispatchEvent(new map.ownerDocument.defaultView.Event("change"));
      await expectAttachedEdge();
    }
    firstChapter.style.width="330px";
    await expectAttachedEdge();
    firstChapter.style.removeProperty("width");

    map.querySelector(".zcs-chapter-card").click();
    await waitFor(() => map.textContent.includes("概念 · 界定折叠概念"), "automatic map generation").catch(async e=>{
      const s=await M.ParagraphGraph.sourceFor(attachment);
      throw Error(e.message+" · "+JSON.stringify(s.chapters.map(c=>[c.title,c.nodes.map(n=>[n.id,n.text])]))+" · "+map.querySelector("output").textContent);
    });
    map.querySelector("header button:last-child").click();
    const q = threads.find((a) => a.quote_text === question.quote_text);
    const userItem = Zotero.Items.getByLibraryAndKey(lib, q.annotation_key);
    const reader = await Zotero.Reader.open(attachment.id);
    await reader._initPromise;
    const internal = reader._internalReader;
    internal.toggleSidebar(true);
    internal.setSidebarView("annotations");
    await reader.navigate({ annotationID: q.annotation_key });
    const rd = reader._iframeWindow.document;
    const box = await waitFor(
      () =>
        rd.querySelector(
          '[data-sidebar-annotation-id="' + q.annotation_key + '"] .comment [contenteditable="true"]',
        ),
      "reader comment editor",
    );
    box.focus();
    const selection = rd.getSelection();
    selection.selectAllChildren(box);
    selection.collapseToEnd();
    rd.execCommand("insertText", false, " 我认为第二次折叠可以省略。");
    box.blur();
    await waitFor(() => userItem.annotationComment.includes("可以省略"), "native comment save");
    await reader.navigate({ annotationID: q.annotation_key });
    await Zotero.Promise.delay(750);
    await snapshot("reader.png");
    win.Zotero_Tabs.select("zotero-pane");
    report.readerEdited = true;
    await state({ step: "followup" });
    await storeAnswer({
      replies: [{ ...question, text: "你的解释与原文一致。", annotation_key: q.annotation_key }],
    });
    discussButton.click();
    await waitFor(() => !discussButton.disabled, "discussion complete");
    if (!userItem.annotationComment.includes("[User]")) throw Error("Discussion: " + output.textContent);
    report.sidebar = true;
    await rpc("tools/call", {
      name: "create_pdf_annotations",
      arguments: {
        item_key: attachment.key,
        annotations: [
          {
            page: 2,
            quote_text: "2 Method",
            color: "#2ea8e5",
            comment: "[User] 复习方法段。",
          },
        ],
      },
    });
    await rpc("tools/call", {
      name: "update_annotation_comment",
      arguments: {
        annotation_key: q.annotation_key,
        append_text: "复盘：第二次折叠可省略。PDF p.2 · 2 Method · “The second fold is optional.”",
        new_color: "#5fb236",
      },
    });
    report.threads = M.ResearchAnnotations.listThreads(attachment);
    report.annotations = report.threads.length;
    await state({ step: "export" });
    for (const mode of ["embedded", "flattened"])
      await rpc("tools/call", {
        name: "export_annotated_pdf",
        arguments: { item_key: attachment.key, output_path: path(mode + ".pdf"), mode },
      });
    async function rpc(method, params) {
      const res = await Zotero.HTTP.request(
        "POST",
        "http://127.0.0.1:" + Zotero.Prefs.get("httpServer.port") + "/codex/research/mcp",
        {
          headers: {
            "Content-Type": "application/json",
            "Zotero-Allowed-Request": "1",
            Authorization: "Bearer " + Zotero.Prefs.get("codexSidebar.researchMCPToken"),
          },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
          responseType: "json",
        },
      );
      if (!res.response.result || res.response.result.isError)
        throw Error("MCP error: " + JSON.stringify(res.response));
      return res.response.result;
    }
    report.protocol = (await rpc("initialize", { protocolVersion: "2025-11-25" })).protocolVersion;
    report.tools = (await rpc("tools/list", {})).tools.map((t) => t.name);
    const answer = await rpc("tools/call", {
      name: "get_annotation_threads",
      arguments: { item_key: attachment.key },
    });
    if (JSON.parse(answer.content[0].text).length !== 4) throw Error("Incorrect MCP response");
    const keyButton = buttons.find(b => /批注全文关键处|Annotate key passages/.test(b.textContent));
    const quotes = [[1,"We measure the paper folds using a grid."],[1,"We compare each side."],
      [2,"We use a paper square to measure each fold."],[2,"Each corner stays on the same square grid."],
      [2,"We compare both sides of each tile."]];
    await storeAnswer({annotations:[
      {...claim,page:1,quote_text:"A fabricated sentence."},
      {...claim,page:1,passage_id:"1.1"},
      ...quotes.map(([page,quote_text])=>({...claim,page,quote_text}))]});
    for (const expected of [4,0]) {
      keyButton.click();
      await waitFor(()=>!keyButton.disabled,"key passage highlights");
      if (expected===4 && !output.textContent.includes("第 1 页 1 条")) throw Error("Missing quote failure summary: "+output.textContent);
      if (!output.textContent.includes("新增 "+expected+" 条")) throw Error("Key passages: "+output.textContent);
    }
    const marked = M.ResearchAnnotations.keyPassages(attachment);
    if (![1,2].every(page => marked.filter(row=>row.page===page).length===2) ||
        report.threads.some(row=>Zotero.Items.getByLibraryAndKey(attachment.libraryID,row.annotation_key).annotationComment!==row.comment))
      throw Error("Key passage cap or reader comment changed");
    const paragraphCall = async (name, args = {}) =>
      JSON.parse(
        (
          await rpc("tools/call", {
            name,
            arguments: { item_key: attachment.key, ...args },
          })
        ).content[0].text,
      );
    const read = await paragraphCall("read_paper_paragraphs", { limit: 32 });
    if (read.total < 5 || read.total !== read.paragraphs.length)
      throw Error("Incomplete paragraph extraction");
    const { version } = read;
    const nodes = read.paragraphs.map((p, i) => ({
      id: p.id,
      title: "段落 " + p.id, category: "推导", action: "推导折叠步骤",
      links: i === 0 ? [] : i === 3 ? [{from:1,type:"contrast",reason:"比较两种合成折叠步骤。"}] :
        i === 4 ? [{from:3,type:"inherit",reason:"延续第一种折叠。"}, {from:4,type:"experiment",reason:"检验第二种折叠。"}] :
        [{ from: i, type: "inherit", reason: "承接前一段的折叠步骤。" }],
    }));
    const scope = panel.querySelector(
      'select[aria-label="配置哪项功能的模型"],select[aria-label="Configure models for"]',
    );
    function configure(feature, effortValue) {
      scope.value = feature;
      scope.dispatchEvent(new win.Event("change"));
      const provider = panel.querySelector('[data-role="Primary"]');
      provider.value = "gemini";
      provider.dispatchEvent(new win.Event("change"));
      const model = provider.parentElement.querySelector("input");
      model.value = "fixture-" + feature;
      model.dispatchEvent(new win.Event("change"));
      const effort = provider.parentElement.querySelectorAll("select")[2];
      effort.value = effortValue;
      effort.dispatchEvent(new win.Event("change"));
    }
    configure("graph", "high");
    configure("node", "low");
    await storeAnswer({ rows: nodes });
    const proposed = await paragraphCall("draft_paragraph_analysis", {
      start: 1,
      limit: nodes.length,
      version,
      feature: "graph",
    });
    const savedGraph = await paragraphCall("save_paragraph_analysis", {
      version,
      revision: read.revision,
      rows: proposed.rows,
    });
    const last = nodes.at(-1);
    await storeAnswer({
      rows: [{ id: last.id, detail: { guide: "解释合成段落。", questions: ["与上一段有何关联？"] } }],
    });
    const nodeDraft = await paragraphCall("draft_paragraph_analysis", {
      start: last.id,
      limit: 1,
      version,
      feature: "node",
    });
    await paragraphCall("save_paragraph_analysis", {
      version,
      revision: savedGraph.revision,
      rows: nodeDraft.rows,
    });
    const savedRows = await paragraphCall("read_paper_paragraphs", { limit: 32 });
    if (!savedRows.paragraphs.at(-1).analysis.detail.questions.length)
      throw Error("Missing stored paragraph guide");
    await storeAnswer({ rows: [{ id: last.id, category: "实验", action: "比较折叠步骤" }] });
    const labelsDraft = await paragraphCall("draft_paragraph_analysis", { start:last.id, limit:1, version, feature:"labels" });
    await paragraphCall("save_paragraph_analysis", { version, revision:savedRows.revision, rows:labelsDraft.rows });
    const refreshed = (await paragraphCall("read_paper_paragraphs", { start:last.id, limit:1 })).paragraphs[0].analysis;
    if (refreshed.action !== "比较折叠步骤" || JSON.stringify(refreshed.links) !== JSON.stringify(last.links) || !refreshed.detail.questions.length)
      throw Error("Label patch damaged paragraph analysis");
    const diagram = panel.querySelector(".zcs-paragraph-panel");
    diagram.open = true;
    map=diagram.querySelector(".zcs-paragraph-workspace");
    const chapterTabs = await waitFor(()=>diagram.querySelectorAll(".zcs-chapter-tabs button").length >= 3 && diagram.querySelectorAll(".zcs-chapter-tabs button"),"two chapter tabs");
    chapterTabs[2].click();
    const titles = await waitFor(
      () =>
        diagram.querySelectorAll(".zcs-paragraph-title").length === nodes.length - 2 &&
        diagram.querySelectorAll(".zcs-paragraph-title"),
      "paragraph graph",
    ).catch(e=>{throw Error(e.message+" · "+JSON.stringify(read.chapters)+" · "+map.querySelector("output").textContent+" · raw="+nodes.length);});
    if (Array.from(titles).some(b=>b.nextElementSibling.childElementCount)) throw Error("Collapsed nodes eagerly built detail");
    if (!titles[titles.length-1].textContent.includes("实验 · 比较折叠步骤")) throw Error("Missing collapsed card label");
    const coloredCard=titles[titles.length-1].parentElement;
    const comparison=diagram.querySelector('article[data-category="推导"]');
    coloredCard.style.transition=comparison.style.transition="none";
    for (const theme of ["light","dark"]) {
      coloredCard.style.colorScheme=comparison.style.colorScheme=theme;
      const surface=win.getComputedStyle(coloredCard).backgroundColor;
      if (surface === win.getComputedStyle(comparison).backgroundColor ||
          surface !== (theme==="light" ? "rgb(246, 238, 220)" : "rgb(59, 52, 38)")) throw Error("Wrong "+theme+" category surface: "+surface);
    }
    coloredCard.style.removeProperty("transition");
    comparison.style.removeProperty("transition");
    coloredCard.style.removeProperty("color-scheme");
    comparison.style.removeProperty("color-scheme");
    titles[titles.length - 1].click();
    if (!titles[titles.length - 1].nextElementSibling.textContent.includes("与上一段有何关联"))
      throw Error("Missing expanded guide");
    const thumb = await waitFor(() => titles[titles.length-1].nextElementSibling.querySelector("img"), "tagged paper figure");
    if (!thumb.src.startsWith("data:image/png") || !thumb.alt.includes("Figure 1")) throw Error("Incorrect original crop");
    if (!diagram.querySelector(".zcs-paragraph-wires [data-kind=experiment]") || !diagram.querySelector(".zcs-paragraph-wires [data-kind=structure]"))
      throw Error("Missing expanded connections");
    const header = titles[titles.length-1], canvas = map.querySelector(".zcs-paragraph-viewport");
    const raised = () => win.getComputedStyle(header.closest("article")).zIndex === "4" &&
      win.getComputedStyle(header.closest(".zcs-paragraph-column")).zIndex === "3";
    if (!raised()) throw Error("Expanded card not raised");
    header.click();
    if (raised()) throw Error("Collapsed card still raised");
    header.click();
    await waitFor(() => {
      const card = header.getBoundingClientRect(), box = canvas.getBoundingClientRect();
      return card.left >= box.left && card.right <= box.right && card.top >= box.top && card.top < box.bottom;
    }, "expanded card remains in view");
    await Zotero.Promise.delay(180);
    const interactive = diagram.querySelector('g[data-interactive-edge]:not(.is-muted)');
    if (!interactive || !diagram.querySelector("article.is-muted")) throw Error("Missing direct-neighbor focus");
    interactive.dispatchEvent(new win.MouseEvent("click",{bubbles:true}));
    const evidence = diagram.querySelector(".zcs-edge-evidence");
    if (evidence.hidden || !evidence.querySelector("span").textContent || evidence.querySelectorAll("button").length !== 3)
      throw Error("Missing relationship rationale or PDF endpoints");
    await snapshot("expanded-chapter.png");
    evidence.querySelector("button:last-child").click();
    if (!evidence.hidden) throw Error("Evidence did not close");
    chapterTabs[1].click();
    await waitFor(()=>diagram.querySelector(".zcs-paragraph-title")?.textContent.startsWith("P1 "), "chapter switch");
    chapterTabs[2].click();
    await waitFor(()=>diagram.querySelector('.zcs-paragraph-title[aria-expanded="true"]')?.textContent.startsWith("P"+last.id+" "), "expanded card restored");
    chapterTabs[1].click();
    diagram.querySelector("button").click();
    await waitFor(
      () => diagram.textContent.includes("概念 · 界定折叠概念"),
      "Codex sidebar dynamic tool write",
    ).catch((e) => {
      throw Error(
        e.message +
          " · " +
          diagram.querySelector("output").textContent +
          " · " +
          panel.closest(".zcs-shell")?.querySelector(".zcs-status-text")?.textContent,
      );
    });
    diagram.scrollIntoView({ block: "center" });
    await Zotero.Promise.delay(550);
    await snapshot("paragraphs.png");
    const nav = await paragraphCall("focus_paper_paragraph", { version, id: last.id });
    if (nav.page !== 2) throw Error("Paragraph navigation mismatch");
    const pdfView = reader._internalReader._primaryView._iframeWindow.PDFViewerApplication.pdfViewer;
    await Zotero.Promise.delay(500);
    await waitFor(() => pdfView.currentPageNumber === 2 &&
      diagram.querySelector('.zcs-paragraph-title[aria-current="location"]') &&
      !diagram.querySelector('.zcs-paragraph-title[aria-current="location"]').textContent.startsWith("P1 "), "PDF scroll follows page two").catch(e=>{throw Error(e.message+" · dims="+[pdfView.container.scrollTop,pdfView.container.clientHeight,pdfView.container.scrollHeight,pdfView.currentScale,win.Zotero_Tabs.selectedID,reader.tabID, ...Zotero.Reader._readers.map(r=>r.tabID+"/"+r.itemID)].join(",")+" · page="+pdfView.currentPageNumber+" · "+
        diagram.querySelector("output").textContent+" · buttons="+[...diagram.querySelectorAll(".zcs-paragraph-title")].map(b=>b.textContent+"="+b.getAttribute("aria-current")).join("/"));});
    pdfView.container.scrollTop = 0;
    await Zotero.Promise.delay(700);
    const first = await waitFor(
      () =>
        diagram.querySelector('.zcs-paragraph-title[aria-current="location"]')?.textContent.startsWith("P1 "),
      "PDF scroll follows P1",
    );
    chapterTabs[2].click();
    const evidenceEdge = await waitFor(() => diagram.querySelector("g[data-interactive-edge]"), "select relationship");
    evidenceEdge.dispatchEvent(new win.KeyboardEvent("keydown",{key:"Enter",bubbles:true}));
    const destination = evidence.querySelectorAll("button")[1];
    const destinationPage = Number(destination.textContent.split("p.").pop());
    destination.click();
    await waitFor(() => !diagram.open && pdfView.currentPageNumber === destinationPage, "relationship endpoint PDF jump");
    {
    diagram.open = true;
    map=diagram.querySelector(".zcs-paragraph-workspace");
    const tab2 = await waitFor(()=>diagram.querySelectorAll(".zcs-chapter-tabs button")[2],"chapter for bulk generation");
    tab2.click();
    const button = await waitFor(()=>diagram.querySelector(".zcs-paragraph-title"),"draggable card");
    const card = button.parentElement, box = button.getBoundingClientRect();
    const x = box.x+16, y = box.y+10;
    win.windowUtils.sendMouseEvent("mousedown",x,y,0,1,0);
    win.windowUtils.sendMouseEvent("mousemove",x+24,y+17,0,1,0, false,0,0,true,1);
    win.windowUtils.sendMouseEvent("mouseup",x+24,y+17,0,1,0);
    await waitFor(()=>card.style.transform !== "translate(0px, 0px)", "dragged card offset");
    const offset = card.style.transform;
    if (button.getAttribute("aria-expanded") !== "false") throw Error("Drag expanded card");
    diagram.querySelector(".zcs-chapter-tabs button").click();
    await waitFor(()=>diagram.querySelector(".zcs-chapter-card"),"chapter overview after drag");
    tab2.click();
    await waitFor(()=>diagram.querySelector(".zcs-paragraph-title")?.parentElement.style.transform === offset,"saved card offset");
    const originalInfer = M.ResearchModels.infer;
    let reviewed = false;
    M.ResearchModels.infer = async (_manager,_choice,prompt) => {
      const input = JSON.parse(prompt.split("Evidence JSON:")[1].trim().split("\n")[0]);
      if (input.candidates) {
        return JSON.stringify({rows:input.candidates.map(c=>{
          const join = c.id === input.candidates[0].id && c.neighbors.some(n=>n.id>c.id);
          if (join) reviewed=true;
          return {id:c.id,mergeInto:join ? c.neighbors.find(n=>n.id>c.id).id : c.id};
        })});
      }
      return JSON.stringify({rows:input.paragraphs.map(p=>prompt.includes('"detail"') ?
        {id:p.id,detail:{guide:"解释折叠实验。",questions:["比较两种折叠方向时，如何验证角度、网格与重复测量次数都能支持同一个解释？".repeat(4)]}} :
        {id:p.id,title:"概述折叠",category:"实验",action:"比较折叠步骤",links:[]})});
    };
    try {
      const bulk = [...diagram.querySelectorAll("button")].find(b=>b.textContent==="生成全篇标题和 AI 简析");
      const progressBar = diagram.querySelector(".zcs-paper-progress progress");
      let partial = false;
      const track = new win.MutationObserver(()=>{
        if (progressBar.value>0 && progressBar.value<progressBar.max) partial=true;
      });
      track.observe(progressBar,{attributes:true});
      bulk.click();
      await waitFor(()=>!bulk.disabled,"whole paper finished");
      track.disconnect();
      if (!partial || progressBar.value !== progressBar.max || !progressBar.getAttribute("aria-valuetext").includes("100%"))
        throw Error("Incomplete persisted card progress");
      if (!diagram.textContent.includes("已完成全部章节") || !reviewed) throw Error("Whole paper generation failed: "+[...diagram.querySelectorAll("output")].map(n=>n.textContent).join(" "));
      for (const c of read.chapters) {
        const result = await paragraphCall("read_paper_paragraphs",{chapter:c.chapter,limit:32});
        if (result.paragraphs.some(p=>!p.analysis?.action || !p.analysis?.detail)) throw Error("Unfinished chapter");
      }
      const combined = await paragraphCall("read_paper_paragraphs",{chapter:2,limit:32});
      const joined = combined.paragraphs.find(p=>p.groupKey);
      if (combined.paragraphs.length >= read.chapters[1].count || !joined?.member_ids?.length) throw Error("No chapter cards merged");
      await waitFor(()=>diagram.querySelectorAll(".zcs-paragraph-title").length === combined.paragraphs.length, "merged card count");
      const joinedTitle = [...diagram.querySelectorAll(".zcs-paragraph-title")].find(b=>b.textContent.startsWith("P"+joined.id+" "));
      if (joinedTitle.getAttribute("aria-expanded") !== "true") joinedTitle.click();
      if (!joinedTitle.nextElementSibling.textContent.includes("合并阅读")) throw Error("Missing merged original");
      await Zotero.Promise.delay(300);
      await snapshot("whole-paper.png");
      const composer = joinedTitle.nextElementSibling.querySelector("textarea");
      const submit = composer.nextElementSibling;
      let firstReply = true;
      M.ResearchModels.infer = async (_manager,choice,prompt) => {
        if (choice.model !== "gpt-6.1-sol" || !prompt.includes("我想比较折叠角度")) throw Error("Wrong card reply context");
        if (firstReply) { firstReply=false; throw Error("Synthetic inference interrupted"); }
        return "可比较**两种折叠角度**。\\(w^\\top x+b\\)";
      };
      const questionSelect = composer.previousElementSibling;
      questionSelect.open=true;
      const chosenQuestion=questionSelect.querySelectorAll("button")[1];
      if (chosenQuestion.scrollWidth>chosenQuestion.clientWidth+1 ||
          chosenQuestion.getBoundingClientRect().right>questionSelect.closest("article").getBoundingClientRect().right+1)
        throw Error("Question escaped card bounds");
      chosenQuestion.click();
      composer.value="我想比较折叠角度";
      composer.dispatchEvent(new win.Event("input"));
      submit.click();
      const retry = await waitFor(()=>[...diagram.querySelectorAll("button")].find(b=>b.textContent==="获取追加评论"),"retry saved answer");
      retry.click();
      await waitFor(()=>diagram.textContent.includes("GPT-6.1 Sol：可比较两种折叠角度。"),"persisted reader reply");
      const formattedReply=[...diagram.querySelectorAll("strong")].find(n=>n.textContent==="两种折叠角度");
      if (!formattedReply?.parentElement.querySelector(".zcs-inline-math math")) throw Error("Card reply formatting missing");
      const turns = (await M.ParagraphGraph.load(attachment,version)).state.discussions[joined.id];
      if (turns.length!==1 || turns[0].question!==chosenQuestion.textContent || !turns[0].question || turns[0].text!=="我想比较折叠角度" || !turns[0].reply) throw Error("Missing saved discussion");
      M.ResearchModels.infer = async () => { throw Error("Repeated completed inference"); };
      bulk.click();
      await waitFor(()=>!bulk.disabled,"resume completed paper");
      if (!diagram.textContent.includes("已完成全部章节")) throw Error("Resume repeated inference");

    } finally { M.ResearchModels.infer = originalInfer; }
    }
    const promote=[...diagram.querySelectorAll("button")].find(b=>b.textContent==="独立标签页");
    promote.click();
    const host=await waitFor(()=>M.ParagraphPanel.hosts.get(attachment.id),"standalone map tab");
    await waitFor(()=>win.Zotero_Tabs.selectedID===host.tab.id && host.root.contains(map),"selected map tab");
    const pop=[...map.querySelectorAll("button")].find(b=>b.textContent==="独立窗口");
    pop.click();
    await waitFor(()=>host.window && map.ownerDocument===host.window.document,"detached map window").catch(e=>{ const w=host.window; throw Error(e.message+" · "+[!!w,w?.closed,w?.document?.readyState,w?.document?.documentElement?.localName,w?.document?.getElementById("map-root")?.localName,map.ownerDocument===win.document,host.root.contains(map),w?.document?.title].join("/")); });
    await waitFor(()=>/最近活动.*\d\d:\d\d/u.test(map.querySelector(".zcs-cli-activity")?.textContent),"model activity time in detached window");
    const zoom=map.querySelector('[aria-label="画布缩放"]');
    zoom.value="0.75";
    zoom.dispatchEvent(new host.window.Event("change"));
    if (map.querySelector(".zcs-paragraph-list").style.zoom!=="0.75") throw Error("Detached map zoom");
    await waitFor(()=>win.Zotero_Tabs.selectedID===reader.tabID,"map alongside PDF");
    if (!map.querySelector(".zcs-paragraph-title") || host.window.closed) throw Error("Detached graph lost content");
    const nativeModel=M.ResearchModels.infer;
    try {
      let hasEvidence=false, translatedQuery=false;
      M.ResearchModels.infer=async (_manager,choice,prompt)=>{
        if (prompt.includes("完整翻译")) {
          if (choice.model!=="fixture-node") throw Error("Incorrect translation model");
          return "纸张沿网格折叠。";
        }
        if (prompt.includes("英文文献检索词")) {translatedQuery=true; return "grid folding";}
        if (prompt.includes('"evidence":[{"id":')) hasEvidence=true;
        return "可沿网格检查折叠。";
      };
      const translate=[...map.querySelectorAll("article button")].find(b=>b.textContent==="翻译本段" && !b.closest("[hidden]"));
      translate.click();
      await waitFor(()=>map.textContent.includes("纸张沿网格折叠。"),"saved paragraph translation");
      const canvas=map.querySelector(".zcs-paragraph-viewport");
      const box=canvas.getBoundingClientRect();
      canvas.dispatchEvent(new host.window.MouseEvent("contextmenu",{bubbles:true,cancelable:true,clientX:box.left+40,clientY:box.top+40}));
      map.querySelector(".zcs-canvas-menu").click();
      const input=await waitFor(()=>map.querySelector(".zcs-question-node textarea"),"created canvas question");
      input.value="标尺？";
      input.dispatchEvent(new host.window.Event("input"));
      input.nextElementSibling.click();
      await waitFor(()=>map.querySelector(".zcs-question-node")?.textContent.includes("可沿网格检查折叠。"),"grounded answer in new node");
      const {state}=await M.ParagraphGraph.load(attachment,version);
      if (!hasEvidence || !translatedQuery || !Object.values(state.translations).includes("纸张沿网格折叠。") ||
          !Object.values(state.questionNodes)[0].turns[0].sources.length) throw Error("Missing persisted answer, sources or translation");
    } finally {M.ResearchModels.infer=nativeModel;}
    const paperLink=[...map.querySelectorAll("article button")].find(b=>!b.closest("[hidden]") && b.textContent.startsWith("原文 p."));
    if (!paperLink) throw Error("Detached map missing PDF link");
    paperLink.click();
    await waitFor(()=>pdfView.currentPageNumber===Number(paperLink.textContent.split("p.").at(-1)),"detached map PDF navigation");
    if (!host.window || map.ownerDocument!==host.window.document) throw Error("PDF navigation dismissed map");
    const rect=map.getBoundingClientRect();
    if (rect.width<200 || rect.height<200) throw Error("Detached viewport collapsed");
    pop.click();
    await waitFor(()=>!host.window && host.root.contains(map),"returned to map tab");
    host.close();
    if (M.ParagraphPanel.hosts.has(attachment.id)) throw Error("Closed map leaked");
    const splitAttachment=await Zotero.Attachments.importFromFile({file:path("split-paper.pdf"),parentItemID:parent.id});
    const splitSource=await M.ParagraphGraph.sourceFor(splitAttachment);
    const drawn=splitSource.chapters.flatMap(c=>c.nodes);
    if (drawn.length!==1 || !drawn[0].text.includes("between each pair") ||
        !["b","90°"].every(text=>drawn[0].supplements.some(n=>n.text.includes(text))) ||
        !drawn[0].supplements.some(n=>n.text.startsWith("Figure 2."))) throw Error("Split PDF projection: "+
      JSON.stringify([drawn.map(p=>[p.text,p.supplements.map(n=>n.text)]),splitSource.paragraphs.map(p=>[p.id,p.kind,p.hidden,p.section,p.text])]));
    for (const page of [1,2]) {
      const hit=await M.ParagraphGraph.call("focus_paper_paragraph",splitAttachment,{version:splitSource.version,id:drawn[0].id,chapter:1,page});
      if (hit.page!==page) throw Error("Split page navigation failed");
    }
    report.scrollMatched = first;
    report.paragraphCount = nodes.length;
    win.ZoteroPane.openPreferences("zotero-codex-settings");
    const prefs=await waitFor(()=>Array.from(Services.wm.getEnumerator(null)).find(w=>w.document?.querySelector(".zcs-plugin-update button")?.textContent),"native update preferences");
    const update=prefs.document.querySelector(".zcs-plugin-update");
    if (!update.textContent.includes(ZoteroCodexPlugin.version) || !/检查更新|Check for updates/.test(update.textContent))
      throw Error("Missing installed version or update action");
    prefs.close();
    report.done = true;
    await state(report);
  } catch (error) {
    await state({ error: String(error), stack: error.stack, report });
  } finally {
    if (Zotero.Profile.dir === PathUtils.join(root, "profile"))
      Services.startup.quit(Ci.nsIAppStartup.eAttemptQuit);
  }
}
