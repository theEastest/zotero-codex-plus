(function (global) {
  "use strict";
  function mount(view) {
    const doc = view.doc;
    function element(tag, text = "") {
      const el = doc.createElementNS("http://www.w3.org/1999/xhtml", tag);
      if (text) el.textContent = text;
      return el;
    }
    const modules = global.ZoteroCodexModules;
    const zh = modules.Localization.effectiveLocale().startsWith("zh");
    const t = (english, chinese) => zh ? chinese : english;
    const panel = element("section");
    const settings = element("div"), nav = element("nav");
    settings.className="zcs-research-settings";
    nav.className="zcs-research-nav";
    nav.setAttribute("aria-label",t("Research","科研"));
    panel.append(nav,settings);
    panel.className = "zcs-research";
    settings.hidden=true;
    const exportRow = element("div");
    const mode = element("select");
    mode.setAttribute("aria-label", t("PDF export mode", "PDF 导出模式"));
    for (const [value, label] of [["embedded", t("Embedded comments", "嵌入批注")],
      ["flattened", t("Print with Q&A appendix", "打印版（含问答附录）")]]) {
      const option = element("option", label);
      option.value = value;
      mode.append(option);
    }
    const exportButton = element("button", t("Export PDF", "导出 PDF"));
    exportButton.type = "button";
    const status = element("output");
    status.setAttribute("aria-live", "polite");
    exportRow.append(mode, exportButton);
    settings.append(exportRow);
    panel.append(status);
    status.hidden=true;
    const scope = element("select");
    scope.setAttribute("aria-label", t("Configure models for", "配置哪项功能的模型"));
    for (const [value, en, cn] of [["","Research defaults","科研默认设置"],["guide","Paper guide","整篇导读"],["discuss","Discussion","继续讨论"],["graph","Paragraph relationships","段落关系"],["node","Paragraph guide","段落导读与问题"]]) {
      const option = element("option", t(en,cn)); option.value=value; scope.append(option);
    }
    const scopeRow=element("div"); scopeRow.append(scope); settings.insertBefore(scopeRow,exportRow);
    const catalogs = new Map(), pendingCatalogs = new Map();
    function choiceRow(title, role, card = false) {
      const feature = () => card ? "node" : scope.value;
      const picker = element("select");
      picker.setAttribute("aria-label",title+" · "+t("Model","模型"));
      let custom = false;
      const row=element("div"), provider=element("select"), model=element("input"), effort=element("select");
      row.className="zcs-research-model-row";
      provider.dataset.role=card ? "Card" : role;
      provider.setAttribute("aria-label",title);
      model.placeholder=t("Default or custom model ID","默认或自定义模型 ID");
      model.setAttribute("aria-label", title+" · "+model.placeholder);
      effort.setAttribute("aria-label",title+" · "+t("Reasoning effort","推理强度"));
      function prefix() { return "research"+role+(feature() ? "."+feature()+"." : ""); }
      function show() {
        const value=provider.value, inherit=value==="inherit", off=value==="off";
        const effective=modules.ResearchModels.choices(view.manager,feature())[role==="Review"?"review":"primary"];
        picker.disabled=model.disabled=effort.disabled=inherit||off;
        const catalog=catalogs.get(effective?.provider) || [];
        const listed = new Map(catalog.map(m=>[m.model,m.displayName || m.model]));
        if (effective?.provider === "codex") for (const id of ["gpt-6.2-astra","gpt-6.1-sol"]) {
          if (!listed.has(id)) listed.set(id,id);
        }
        if (effective?.model && !listed.has(effective.model)) listed.set(effective.model,effective.model);
        picker.replaceChildren();
        for (const [id,label] of [["",t("Provider default","供应商默认")],...listed,["__custom",t("Custom model…","自定义模型…")]]) {
          const option=element("option",label); option.value=id; picker.append(option);
        }
        picker.value=custom ? "__custom" : (effective?.model || "");
        model.hidden=!custom || picker.disabled;
        model.value=effective?.model || "";
        effort.replaceChildren();
        const available=catalog.find(m=>m.model===effective?.model)?.supportedReasoningEfforts;
        const levels=available?.length ? available.filter(e=>["low","medium","high","xhigh","max"].includes(e)) :
          ["low","medium","high","xhigh",...((effective?.provider||value)==="gemini"?["max"]:[])];
        for (const id of ["",...new Set([...levels,...(effective?.effort?[effective.effort]:[])])]) {
          const option=element("option",id||t("Default effort","默认强度")); option.value=id; effort.append(option);
        }
        effort.value=effective?.effort || "";
      }
      function refresh() {
        custom=false;
        row.hidden=card && !!scope.value;
        provider.replaceChildren();
        for (const [id,label] of [...(feature()?[["inherit",t("Use defaults","沿用默认")]]:[]),
          ...(role==="Review"?[["off",t("Off","关闭")]]:[]),["codex","Codex"],["gemini","Gemini"]]) {
          const option=element("option",label); option.value=id; provider.append(option);
        }
        provider.value=view.manager.getPreference(prefix()+"Provider") || (feature()?"inherit":role==="Review"?"off":"codex");
        show();
      }
      async function fetchCatalog() {
        const id=provider.value;
        if (!["gemini","codex"].includes(id) || catalogs.has(id)) return;
        if (!pendingCatalogs.has(id)) pendingCatalogs.set(id,modules.ResearchModels.listModels(view,id));
        try { catalogs.set(id,await pendingCatalogs.get(id)); if (provider.value===id && !custom) show(); }
        catch { picker.title=t("Catalog unavailable. Choose a custom model or try again.","暂时无法获取列表，可选自定义模型或重试。"); }
        finally { pendingCatalogs.delete(id); }
      }
      picker.addEventListener("focus",fetchCatalog);
      picker.addEventListener("change",()=>{
        custom=picker.value==="__custom";
        if (!custom) view.manager.setPreference(prefix()+"Model."+provider.value,picker.value);
        show();
        if (custom) model.focus();
      });
      refresh(); scope.addEventListener("change",refresh);
      provider.addEventListener("change",()=>{custom=false;view.manager.setPreference(prefix()+"Provider",provider.value==="inherit"?"":provider.value);show();});
      model.addEventListener("change",()=>{view.manager.setPreference(prefix()+"Model."+provider.value,model.value.trim());show();});
      effort.addEventListener("change",()=>{view.manager.setPreference(prefix()+"Effort."+provider.value,effort.value);show();});
      row.append(element("span",title),provider,picker,model,effort); settings.insertBefore(row,exportRow);
    }
    choiceRow(t("Lead model","主推理模型"),"Primary");
    choiceRow(t("Independent review","独立复核"),"Review");
    choiceRow(t("Paragraph card reasoning","段落卡片推理"),"Primary",true);
    const geminiPath = element("input");
    geminiPath.placeholder = t("Antigravity executable (auto-detect)", "Antigravity 可执行文件路径（自动检测）");
    geminiPath.setAttribute("aria-label", geminiPath.placeholder);
    geminiPath.value = view.manager.getPreference("researchGeminiPath") || "";
    geminiPath.addEventListener("change", () => view.manager.setPreference("researchGeminiPath", geminiPath.value.trim()));
    const pathRow = element("div");
    geminiPath.addEventListener("change",()=>catalogs.delete("gemini"));
    pathRow.append(geminiPath);
    settings.insertBefore(pathRow, exportRow);
    function updateGeminiPath() {
      const choices=modules.ResearchModels.choices(view.manager,scope.value);
      pathRow.hidden = modules.ResearchModels.choices(view.manager,"node").primary.provider !== "gemini" && choices.primary.provider !== "gemini" && choices.review?.provider !== "gemini";
    }
    panel.addEventListener("change", updateGeminiPath);
    updateGeminiPath();
    const discovery = element("div");
    discovery.className="zcs-research-discovery";
    discovery.hidden=true;
    const query = element("input"), source = element("select"), from = element("input"), until = element("input");
    query.placeholder = t("Keywords or research topic", "关键词或研究方向");
    for (const [id, name] of [["arxiv", "arXiv"], ["s2", "Semantic Scholar"]]) {
      const option = element("option", name); option.value = id; source.append(option);
    }
    from.type = until.type = "date";
    from.setAttribute("aria-label", t("Published from", "起始日期"));
    until.setAttribute("aria-label", t("Published through", "截止日期"));
    const collection = element("select");
    collection.setAttribute("aria-label", t("Destination collection", "目标分类"));
    let selectedLibrary;
    function currentLibrary() {
      return view.item?.libraryID || global.Zotero.getActiveZoteroPane()?.getSelectedLibraryID() || global.Zotero.Libraries.userLibraryID;
    }
    function collections() {
      selectedLibrary = currentLibrary();
      collection.replaceChildren();
      const auto = element("option", t("Classify by topic", "按主题自动归类")); auto.value = ""; collection.append(auto);
      for (const c of global.Zotero.Collections.getByLibrary(selectedLibrary)) {
        const option = element("option", c.name); option.value = c.key; collection.append(option);
      }
    }

    const find = element("button", t("Search", "检索")); find.type = "button";
    const results = element("div");
    discovery.append(query, source, from, until, collection, find, results);
    panel.insertBefore(discovery,status);
    find.addEventListener("click", async () => {
      find.disabled = true;
      if (currentLibrary() !== selectedLibrary) collections();
      const libraryID = selectedLibrary;
      results.replaceChildren();
      try {
        const papers = await modules.ResearchLibrary.search({ query: query.value, source: source.value,
          date_from: from.value, date_to: until.value }, libraryID);
        if (!papers.length) results.append(element("p", t("No results", "没有检索结果")));
        for (const paper of papers) {
          const article = element("article");
          article.append(element("strong", paper.title), element("p", [paper.date, paper.authors.join(", ")].filter(Boolean).join(" · ")));
          const summary = element("details");
          summary.append(element("summary", t("Abstract", "摘要")), element("p", paper.abstract));
          article.append(summary);
          if (paper.candidates.length) article.append(element("p", t("Similar titles", "相似条目") + " · " + paper.candidates.map(c => c.title).join(" / ")));
          const add = element("button", paper.exists ? t("Use existing item", "使用已有条目") : t("Import PDF", "导入 PDF"));
          add.type = "button"; add.disabled = !paper.pdf_url;
          add.addEventListener("click", async () => {
            if (currentLibrary() !== libraryID) { status.textContent = t("Search again in this library.", "请在当前库重新检索。"); return; }
            add.disabled = true;
            try {
              const saved = await modules.ResearchLibrary.importPaper({ paper_id: paper.paper_id,
                pdf_url: paper.pdf_url, collection_key: collection.value }, libraryID);
              status.textContent = t("Saved", "已入库") + " · " + saved.item_key;
            }
            catch (error) { status.textContent = error.message; add.disabled = false; }
          });
          article.append(add); results.append(article);
        }
      }
      catch (error) { status.textContent = error.message; }
      finally { find.disabled = false; }
    });
    const actions = element("div");
    const automatic=element("div");
    automatic.hidden=true;
    automatic.append(actions);
    panel.insertBefore(automatic,status);
    let busy = false;
    for (const [id, label] of [["guide", t("Read and annotate", "导读并批注")], ["keyPassages", t("Annotate key passages", "批注全文关键处")], ["discuss", t("Continue discussion", "继续讨论")]]) {
      const button = element("button", label);
      button.type = "button";
      actions.append(button);
      button.addEventListener("click", async () => {
        if (busy) return;
        const epoch = view.contextEpoch, item = view.item;
        const ensureCurrent = () => {
          if (view.destroyed || view.contextEpoch !== epoch || view.item !== item) throw new Error(t("Paper changed.", "当前文献已切换。"));
        };
        busy = true;
        for (const b of actions.children) b.disabled = true;
        try {
          const context = view.context || await view.refreshContext();
          const attachment = context?.attachmentID && await global.Zotero.Items.getAsync(context.attachmentID);
          if (!attachment) throw new Error(t("Select a paper with a PDF.", "请选择有 PDF 附件的文献。"));
          ensureCurrent();
          if (id === "guide") view.openParagraphMap(true);
          status.textContent = t("Reading PDF…", "正在读取 PDF…");
          const answer = await modules.ResearchGuide.execute(id, { attachment, manager: view.manager, ensureCurrent,
            choices: modules.ResearchModels.choices(view.manager,id === "keyPassages" ? "guide" : id), language: modules.Localization.effectiveLocale() });
          ensureCurrent();
          status.textContent = answer;
        }
        catch (error) { status.textContent = error.message; }
        finally { busy = false; for (const b of actions.children) b.disabled = false; }
      });
    }
    exportButton.addEventListener("click", async () => {
      const epoch = view.contextEpoch;
      exportButton.disabled = true;
      try {
        const context = view.context || await view.refreshContext();
        const attachment = context?.attachmentID && await global.Zotero.Items.getAsync(context.attachmentID);
        if (!attachment) throw new Error(t("Select a paper with a PDF.", "请选择有 PDF 附件的文献。"));
        const { FilePicker } = global.ChromeUtils.importESModule("chrome://zotero/content/modules/filePicker.mjs");
        const picker = new FilePicker();
        picker.init(doc.defaultView, exportButton.textContent, picker.modeSave);
        picker.defaultString = attachment.key + "-" + mode.value + ".pdf";
        picker.appendFilter("PDF", "*.pdf");
        if (await picker.show() === picker.returnCancel || !view.isCurrentContext(epoch, context)) return;
        const result = await modules.ResearchExport.exportPdf(attachment, picker.file, mode.value);
        if (view.isCurrentContext(epoch, context)) status.textContent = result.output_path;
      }
      catch (error) { status.textContent = error.message; }
      finally { exportButton.disabled = false; }
    });
    let map=modules.ParagraphPanel.mount(view,element,replaceMap);
    panel.insertBefore(map,status);
    const panes=[settings,discovery,map,automatic];
    const labels=[t("Research defaults","科研默认设置"),t("Find new papers","检索新论文"),t("Paragraph map","段落脉络图"),t("Auto annotations","自动批注")];
    const buttons=labels.map((label,index)=>{
      const button=element("button",label);
      button.type="button";
      const pane=panes[index];
      pane.id=doc.defaultView.crypto.randomUUID();
      button.setAttribute("aria-controls",pane.id);
      button.setAttribute("aria-expanded","false");
      nav.append(button);
      button.onclick=()=>{
        const open=button.getAttribute("aria-expanded")!=="true";
        if (index===2 && open) {
          view.openParagraphMap();
          return;
        }
        const next=open ? panes[index] : null;
        map.open=next===map;
        automatic.hidden=next!==automatic;
        settings.hidden=next!==settings;
        discovery.hidden=next!==discovery;
        if (next===discovery) collections();
        buttons.forEach((b,i)=>b.setAttribute("aria-expanded",String(panes[i]===next)));
        status.hidden=!next;
      };
      return button;
    });
    function replaceMap() {
      const old=map;
      old.removeEventListener("toggle",syncMap);
      map=modules.ParagraphPanel.mount(view,element,replaceMap);
      map.id=old.id;
      panes[2]=map;
      old.replaceWith(map);
      map.addEventListener("toggle",syncMap);
      syncMap();
    }
    function syncMap() {
      buttons[2].setAttribute("aria-expanded",String(map.open));
      if (map.open) {
        settings.hidden=discovery.hidden=true;
        buttons[0].setAttribute("aria-expanded","false");
        buttons[1].setAttribute("aria-expanded","false");
      }
      status.hidden=automatic.hidden && settings.hidden && discovery.hidden && !map.open;
    }
    map.addEventListener("toggle",syncMap);
    return panel;
  }
  (global.ZoteroCodexModules ||= {}).ResearchPanel = { mount };
})(globalThis);
