(function (global) {
  "use strict";
  const modules = (global.ZoteroCodexModules ||= {});
  const graphAPI = modules.ParagraphGraph;
  const hosts = new Map();
  function mount(view, el, replaceSidebarMap) {
    let host = null;
    const panel = el("details"),
      heading = el("summary", "段落脉络图");
    panel.className = "zcs-paragraph-panel";
    const actions = el("div"),
      generate = el("button", "生成 / 补全段落图"),
      all = el("button", "生成全篇标题和 AI 简析"),
      labels = el("button", "补全卡片标题"),
      follow = el("input"),
      label = el("label");
    generate.type = "button";
    follow.type = "checkbox";
    follow.checked = true;
    label.append(follow, " 随原文滚动");
    actions.append(generate, all, labels, label);
    all.type = "button";
    const job = el("div"), jobStage = el("span"), jobCount = el("span"), meter = el("progress");
    job.className = "zcs-paper-progress";
    meter.setAttribute("aria-label","全篇卡片完成度");
    job.append(jobStage,jobCount,meter);
    job.hidden = true;
    job.setAttribute("aria-live","polite");
    all.onclick = async () => {
      if (!attachment || all.disabled) return;
      const pdf = attachment, epoch = view.contextEpoch;
      const current = () => host ? !host.closed : !view.destroyed && view.contextEpoch === epoch;
      all.disabled = true;
      job.hidden = false;
      jobStage.textContent = "正在读取全篇进度…";
      jobCount.textContent = "";
      meter.removeAttribute("value");
      meter.removeAttribute("aria-valuetext");
      try {
        await graphAPI.completePaper(pdf, ({done,total,message}) => {
          if (!current()) return;
          const percent = total ? Math.floor(done*100/total) : 0;
          jobStage.textContent = message;
          jobCount.textContent = "已完成 "+done+" / "+total+" 张卡片 · "+percent+"%";
          meter.max = Math.max(1,total);
          meter.value = done;
          meter.setAttribute("aria-valuetext",jobCount.textContent);
        },current);
        if (current()) jobStage.textContent = "已完成全部章节的标题和 AI 简析。";
      } catch (error) { if (current()) jobStage.textContent = error.message; }
      finally { all.disabled = false; }
    };
    labels.type = "button";
    labels.onclick = () => task(null, true).catch(error => { status.textContent = error.message; });
    const status = el("output"),
      viewport = el("div"),
      list = el("div");
    viewport.className = "zcs-paragraph-viewport";
    list.className = "zcs-paragraph-list";
    viewport.append(list);
    let drag = null;
    viewport.addEventListener("pointerdown", event => {
      if (event.button !== 0 || event.pointerType !== "mouse" || event.target.closest("article, button, [data-interactive-edge]")) return;
      drag = {id:event.pointerId, x:event.clientX, y:event.clientY, left:viewport.scrollLeft, top:viewport.scrollTop};
      viewport.setPointerCapture(event.pointerId);
      viewport.classList.add("is-panning");
    });
    viewport.addEventListener("pointermove", event => {
      if (drag?.id === event.pointerId) viewport.scrollTo(drag.left + drag.x - event.clientX, drag.top + drag.y - event.clientY);
    });
    viewport.addEventListener("lostpointercapture", () => {
      drag = null;
      viewport.classList.remove("is-panning");
    });
    const workspace = el("section");
    workspace.className = "zcs-paragraph-workspace";
    workspace.setAttribute("popover", "manual");
    workspace.setAttribute("aria-label", "段落脉络图");
    function formattedBlock(tag,text,label="") {
      const node=workspace.ownerDocument.createElementNS("http://www.w3.org/1999/xhtml",tag);
      if (label) node.append(el("strong",label));
      modules.Sidebar.appendMarkdown(workspace.ownerDocument,node,text);
      return node;
    }
    function setInline(node,text) {
      node.replaceChildren();
      // Question controls own their click target, including formatted link labels.
      modules.Markdown.appendInlines(workspace.ownerDocument,node,text,{resolveLink:()=>({kind:"text"})});
      return node;
    }
    const toolbar = el("header"), close = el("button", "返回阅读"), zoom = el("select");
    zoom.setAttribute("aria-label", "画布缩放");
    for (const scale of [0.5, 0.75, 1, 1.25, 1.5]) {
      const choice = el("option", scale * 100 + "%");
      choice.value = scale;
      zoom.append(choice);
    }
    zoom.value = "1";
    let scale = 1;
    zoom.onchange = () => {
      const ratio = Number(zoom.value) / scale;
      const x = (viewport.scrollLeft + viewport.clientWidth / 2) * ratio;
      const y = (viewport.scrollTop + viewport.clientHeight / 2) * ratio;
      scale = Number(zoom.value);
      list.style.zoom = zoom.value;
      viewport.scrollTo(x - viewport.clientWidth / 2, y - viewport.clientHeight / 2);
      scheduleDraw();
    };
    const separate=el("button","独立标签页"), float=el("button","独立窗口");
    separate.type=float.type="button";
    separate.disabled=float.disabled=true;
    actions.append(zoom,separate,float,close);
    toolbar.append(el("strong", "段落脉络图"), actions);
    const ns = "http://www.w3.org/2000/svg";
    const overview = workspace.ownerDocument.createElementNS(ns, "svg");
    overview.classList.add("zcs-paragraph-overview");
    overview.setAttribute("aria-label", "全图导航");
    const bounds = workspace.ownerDocument.createElementNS(ns,"rect");
    bounds.classList.add("zcs-map-window");
    function updateOverview() {
      const scale = Number(zoom.value);
      bounds.setAttribute("x", viewport.scrollLeft / scale);
      bounds.setAttribute("y", viewport.scrollTop / scale);
      bounds.setAttribute("width", viewport.clientWidth / scale);
      bounds.setAttribute("height", viewport.clientHeight / scale);
    }
    viewport.addEventListener("scroll",updateOverview,{passive:true});
    overview.addEventListener("click", event => {
      const pt = overview.createSVGPoint();
      pt.x = event.clientX; pt.y = event.clientY;
      const point = pt.matrixTransform(overview.getScreenCTM().inverse());
      viewport.scrollTo(point.x * Number(zoom.value) - viewport.clientWidth / 2,
        point.y * Number(zoom.value) - viewport.clientHeight / 2);
    });
    const tabs = el("nav");
    tabs.className = "zcs-chapter-tabs";
    tabs.setAttribute("aria-label","章节导览");
    const evidence = el("section");
    evidence.className = "zcs-edge-evidence";
    evidence.setAttribute("aria-label","段落关系依据");
    evidence.hidden = true;
    const activity=el("div");
    activity.className="zcs-cli-activity";
    activity.hidden=true;
    function showActivity(id) {
      if (!attachment || id!==attachment.id) return;
      const rows=Array.from(modules.ResearchModels.activities.get(id) || []);
      activity.hidden=!rows.length;
      activity.textContent=rows.map(row=>row.model+" · "+row.phase+" · 最近活动 "+
        new Date(row.time).toLocaleTimeString("zh-CN",{hour12:false})).join(" ｜ ");
    }
    workspace.append(toolbar, tabs, status, job, activity, evidence, viewport, overview);
    let currentChapter = 0, paintedChapter = null, drawFrame = 0, drawWindow = null, drawCurrent = null;
    const chapterViews = new Map(), replyDrafts = new Map(), replyStates = new Map();
    function scheduleDraw() {
      if (drawFrame || !drawCurrent) return;
      drawWindow = workspace.ownerDocument.defaultView;
      drawFrame = drawWindow.requestAnimationFrame(() => {
        drawFrame = 0;
        drawCurrent?.();
      });
    }
    function observeCanvas() {
      if (drawFrame) drawWindow.cancelAnimationFrame(drawFrame);
      drawFrame=0;
      observer?.disconnect();
      observer=new workspace.ownerDocument.defaultView.ResizeObserver(scheduleDraw);
      for (const node of [list,viewport]) observer.observe(node);
      for (const button of buttons.values()) observer.observe(button.parentElement);
      scheduleDraw();
    }
    const questionDrafts=new Map(), collapsedQuestions=new Set(), activeRequests=new Set();
    let dismissCanvasMenu;
    viewport.addEventListener("contextmenu",event=>{
      if (!attachment || !source || event.target.closest("article,button,input,textarea,[data-interactive-edge]")) return;
      event.preventDefault();
      dismissCanvasMenu?.();
      const pdf=attachment, data=source, chapter=currentChapter, box=list.getBoundingClientRect();
      const x=Math.max(0,(event.clientX-box.left)/scale), y=Math.max(0,(event.clientY-box.top)/scale);
      const doc=workspace.ownerDocument, menu=el("button","创建提问节点");
      menu.className="zcs-canvas-menu"; menu.type="button";
      menu.style.left=x+"px"; menu.style.top=y+"px";
      list.append(menu);
      const visible=viewport.getBoundingClientRect(), buttonBox=menu.getBoundingClientRect();
      menu.style.left=Math.max(0,x-Math.max(0,buttonBox.right-visible.right+8)/scale)+"px";
      menu.style.top=Math.max(0,y-Math.max(0,buttonBox.bottom-visible.bottom+8)/scale)+"px";
      menu.focus({preventScroll:true});
      const outside=e=>{if (!menu.contains(e.target)) dismiss();};
      const dismiss=()=>{
        menu.remove(); doc.removeEventListener("pointerdown",outside,true);
        dismissCanvasMenu=null;
      };
      dismissCanvasMenu=dismiss;
      doc.addEventListener("pointerdown",outside,true);
      menu.onkeydown=e=>{if (e.key==="Escape"){e.stopPropagation();dismiss();}};
      menu.onclick=async()=>{
        dismiss();
        try {
          const id=await graphAPI.createQuestion(pdf,data,chapter,x,y);
          if (attachment!==pdf || currentChapter!==chapter) return;
          await render();
          list.querySelector('[data-question-id="'+id+'"] textarea')?.focus();
        } catch(error) {status.textContent=error.message;}
      };
    });
    function switchChapter(index, target) {
      if (index === currentChapter && !target) return;
      if (paintedChapter === currentChapter) chapterViews.set(currentChapter, {
        left:viewport.scrollLeft / scale, top:viewport.scrollTop / scale, expanded:selected,
      });
      currentChapter = index;
      selected = target || chapterViews.get(index)?.expanded || null;
      void render().then(()=>{
        if (index === currentChapter && target) revealCard(target);
      }).catch(e=>{status.textContent=e.message;});
    }
    function buildTabs() {
      tabs.replaceChildren();
      for (const [index,title] of ["章节总览",...source.chapters.map(c=>c.title)].entries()) {
        const tab = el("button",title);
        tab.type = "button";
        tab.title = title;
        tab.onkeydown = event => {
          const n = tabs.children.length;
          const next = {ArrowRight:(index+1)%n, ArrowLeft:(index+n-1)%n, Home:0, End:n-1}[event.key];
          if (next === undefined) return;
          event.preventDefault();
          tabs.children[next].focus();
          switchChapter(next);
        };
        tab.onclick = () => switchChapter(index);
        tabs.append(tab);
      }
    }
    panel.append(heading, workspace);
    function openHost(asWindow) {
      if (!attachment) return;
      const win=view.doc.defaultView, tabsAPI=win.Zotero_Tabs;
      const prior=hosts.get(attachment.id);
      if (prior && prior!==host) { panel.open=false; prior.focus(asWindow); return; }
      if (!host) {
        const title="段落脉络图 · "+(view.context?.title || attachment.getField("title") || attachment.key);
        const tab=tabsAPI.add({type:"paragraph-map",title,data:{},select:false,onClose:()=>dispose()});
        const root=el("div");
        root.className="zcs-shell zcs-map-host";
        tab.container.append(root);
        workspace.hidePopover();
        workspace.removeAttribute("popover");
        root.append(workspace);
        host={tab,root,title,focus:openHost,generate:()=>void completeMissing().catch(e=>{status.textContent=e.message;}),closed:false,window:null,
          close:()=>tabsAPI.close(tab.id)};
        hosts.set(attachment.id,host);
        win.addEventListener("unload",dispose,{once:true});
        replaceSidebarMap();
        separate.hidden=true;
        close.textContent="关闭脉络图";
      }
      if (!asWindow) {
        if (host.window) host.window.close();
        tabsAPI.select(host.tab.id);
      } else if (host.window) host.window.focus();
      else {
        const w=win.openDialog("chrome://zotero-codex-map/content/map-window.xhtml","_blank",
          "chrome,dialog=no,resizable,centerscreen,width=900,height=740");
        host.window=w;
        w.addEventListener("load",()=>{
          if (host.closed || w.closed) return;
          w.document.title=host.title;
          const style=w.document.createElementNS("http://www.w3.org/1999/xhtml","style");
          style.textContent=view.manager.stylesheetText;
          w.document.documentElement.append(style);
          w.document.getElementById("map-root").append(workspace);
          float.textContent="返回标签页";
          const tools=el("div");
          tools.className="zcs-map-window-tools";
          const show=el("button","显示独立窗口"), dock=el("button","放回标签页");
          show.onclick=()=>w.focus();
          dock.onclick=()=>openHost(false);
          tools.append(show,dock);
          host.root.replaceChildren(tools);
          void global.Zotero.Reader.open(attachment.id).then(()=>{
            if (!host.closed && !w.closed) { bindScroll(); w.focus(); }
          }).catch(error=>{status.textContent=error.message;});
          observeCanvas();
          w.addEventListener("unload",()=>{
            host.window=null;
            if (!host.closed) {
              host.root.replaceChildren(workspace);
              float.textContent="独立窗口";
              observeCanvas();
            }
          },{once:true});
        },{once:true});
      }
      observeCanvas();
      function dispose() {
        if (!host || host.closed) return;
        host.closed=true;
        win.removeEventListener("unload",dispose);
        hosts.delete(attachment.id);
        host.window?.close();
        reset();
      }
    }
    separate.onclick=()=>openHost(false);
    float.onclick=()=>openHost(!host?.window);
    close.onclick = () => { if (host) host.close(); else panel.open=false; };
    workspace.onkeydown = event => {
      if (!host && event.key === "Escape") { event.preventDefault(); panel.open = false; }
    };
    let windowOnOpen = false, generateOnOpen = false, renderID = 0;
    view.openParagraphMap = (generateMissing = false) => {
      const existing=hosts.get(view.context?.attachmentID);
      if (existing) { existing.focus(true); if (generateMissing) existing.generate(); return; }
      windowOnOpen=true;
      generateOnOpen ||= generateMissing;
      if (panel.open && source && generateOnOpen) {
        generateOnOpen = false;
        void completeMissing().catch(error => { status.textContent = error.message; });
      }
      panel.open = true;
    };
    async function completeMissing() {
      const current = attachment;
      const saved = await graphAPI.load(current, source.version);
      if (attachment !== current) return;
      const {state} = graphAPI.readingView(rawSource,saved.state);
      if (current === attachment && source.chapters.some(c=>c.nodes.some(p => !state.rows[p.id]?.detail || !state.rows[p.id]?.action))) await task();
    }
    let attachment,
      source, rawSource, cardFor = new Map(),
      version = 0,
      cleanupScroll,
      observer,
      active,
      selected,
      buttons = new Map();
    function reset() {
      dismissCanvasMenu?.();
      version++;
      currentChapter = 0;
      paintedChapter = null;
      chapterViews.clear();
      if (drawFrame) drawWindow.cancelAnimationFrame(drawFrame);
      drawFrame = 0;
      drawCurrent = null;
      tabs.replaceChildren();
      cleanupScroll?.();
      cleanupScroll = null;
      observer?.disconnect();
      observer = null;
      graphAPI.listeners.delete(changed);
      modules.ResearchModels.activityListeners.delete(showActivity);
      activity.hidden=true;
      buttons.clear();
      evidence.hidden = true;
      evidence.replaceChildren();
      list.replaceChildren();
      source = rawSource = attachment = active = selected = null;
      job.hidden = !all.disabled;
      cardFor.clear();
      status.textContent = "";
    }
    view.resetParagraphGraph = () => {
      reset();
      generateOnOpen = false;
      workspace.hidePopover();
      panel.open = false;
    };
    function changed(id, focused) {
      if (focused && attachment?.id === id && panel.open) {
        focused = cardFor.get(focused) || focused;
        const ch = source.paragraphs[focused-1]?.chapter;
        if (ch && currentChapter !== ch) switchChapter(ch,focused);
        bindScroll();
        mark(focused,true);
        return;
      }
      if (attachment?.id === id && panel.open)
        void render().catch((e) => {
          status.textContent = e.message;
        });
    }
    function revealCard(id) {
      const button = buttons.get(id);
      if (!button) return;
      const card = button.parentElement.getBoundingClientRect();
      const box = viewport.getBoundingClientRect();
      function offset(start,end,low,high) {
        if (start < low || end-start > high-low) return start-low;
        return Math.max(0,end-high);
      }
      viewport.scrollBy(offset(card.left,card.right,box.left+12,box.left+viewport.clientWidth-12),
        offset(card.top,card.bottom,box.top+12,box.top+viewport.clientHeight-12));
    }
    function mark(id, scroll = false) {
      if (!currentChapter) return;
      if (active === id) return;
      buttons.get(active)?.removeAttribute("aria-current");
      active = id;
      const b = buttons.get(id);
      if (!b) return;
      b.setAttribute("aria-current", "location");
      if (scroll) revealCard(id);
    }
    async function task(id, labelsOnly = false) {
      if (!attachment || !source) return;
      if (host && (view.destroyed || view.context?.attachmentID!==attachment.id))
        throw Error("请先在原侧栏选中这篇论文，再生成段落关系。");
      if (view.elements.input.value.trim() || view.images.length || view.editingMessage)
        throw Error("请先发送或暂存当前草稿。");
      if (
        view.running ||
        view.creatingTask ||
        view.contextTransitioning ||
        view.manager.preparationFor?.(view)
      )
        throw Error("请等待当前任务结束。");
      const base =
        "处理当前 Zotero PDF 附件 " +
        attachment.key +
        "。先调用 read_paper_paragraphs 获取 version、revision 与段落，必须通过工具保存结果。";
      const scope = currentChapter ? "仅处理 chapter="+currentChapter+"。" : "遍历返回的 chapters。";
      const prompt = labelsOnly ? base + scope + "按章节分页读取，仅对缺少 category 或 action 的连续段落调用 feature=labels，指定 chapter、start、limit，保存返回的 id、category、action。保留已有关系与导读。"
        : id
        ? base +
          "为段落 " +
          id +
          " 调用 draft_paragraph_analysis（feature=node，start=" +
          id +
          "，chapter="+currentChapter+"，limit=1），再用 save_paragraph_analysis 保存 detail。"
        : base +
          scope+"先按章对原始阅读段调用 feature=merge 判断短段，保存非空 rows 后重新读取章节。保留 draft 返回的 groupKey。已有关系但缺少 category/action 的段落，单独调用 feature=labels 并保存。对 read 和 draft 均传 chapter，用 next_start 跳过页眉页脚，分批处理章内段落。用 draft_paragraph_analysis（feature=graph）生成主前驱与其他前向关系，随即用 save_paragraph_analysis 写入；再对缺少导读的节点调用 feature=node 并写入。保留已完成节点，逐批直到所有段落都有关系、导读和问题。按用户设置使用主模型与复核。";
      // Dynamic tools are registered at thread creation. Keep a legacy thread in
      // chat history and start a tool-capable sidebar thread on the first graph action.
      const binding = "paragraphToolsThread.v4." + modules.Protocol.paperContextKey(view.context);
      if (view.threadID && view.manager.getPreference(binding) !== view.threadID) {
        view.resetConversation({ clearBinding: false, focus: false });
      }
      view.elements.input.value = prompt;
      await view.send();
    }
    generate.addEventListener("click", () =>
      task().catch((e) => {
        status.textContent = e.message;
      }),
    );

    function bindScroll() {
      cleanupScroll?.();
      const reader = global.Zotero.Reader._readers?.find(
        (r) => r.itemID === attachment.id && !r._isTabClosed,
      );
      const viewPDF = reader?._internalReader?._lastView || reader?._internalReader?._primaryView;
      const frame = viewPDF?._iframeWindow,
        viewer = frame?.PDFViewerApplication?.pdfViewer,
        container = viewer?.container;
      if (!container) return;
      const pages = new Map();
      for (const node of source.chapters.flatMap(c=>c.nodes))
        for (const part of [node,...(node.supplements || [])].flatMap(n=>n.parts)) {
          if (!pages.has(part.page)) pages.set(part.page, []);
          pages.get(part.page).push({ id: node.id, part });
        }
      let frameID = 0;
      function update() {
        frameID = 0;
        if (!follow.checked || !panel.open) return;
        const line = container.getBoundingClientRect().top + container.clientHeight * 0.3;
        const visible = viewer._getVisiblePages?.().views;
        const numbers = visible?.length ? Array.from(visible, (v) => v.id) : [viewer.currentPageNumber];
        let best = Infinity,
          id = null;
        for (const n of numbers) {
          const pageView = viewer.getPageView(n - 1);
          if (!pageView?.viewport || !pageView.div) continue;
          const top = pageView.div.getBoundingClientRect().top + pageView.div.clientTop;
          for (const row of pages.get(n) || []) {
            for (const rect of row.part.rects) {
              const matrix = pageView.viewport.transform;
              const y0 = matrix[1] * rect[0] + matrix[3] * rect[1] + matrix[5];
              const y1 = matrix[1] * rect[2] + matrix[3] * rect[3] + matrix[5];
              const delta = Math.max(top + Math.min(y0, y1) - line, line - top - Math.max(y0, y1), 0);
              if (delta < best) {
                best = delta;
                id = row.id;
              }
            }
          }
        }
        if (id && currentChapter) {
          id = cardFor.get(id) || id;
          const ch = source.paragraphs[id-1].chapter;
          if (ch && ch !== currentChapter && active !== id) switchChapter(ch,id);
          mark(id,true);
        }
      }
      function scroll() {
        if (!frameID) frameID = frame.requestAnimationFrame(update);
      }
      container.addEventListener("scroll", scroll, { passive: true });
      follow.addEventListener("change", scroll);
      update();
      cleanupScroll = () => {
        container.removeEventListener("scroll", scroll);
        follow.removeEventListener("change", scroll);
        if (frameID) frame.cancelAnimationFrame(frameID);
      };
    }

    async function render() {
      if (!attachment || !source) return;
      const token = version, request = ++renderID;
      const saved = await graphAPI.load(attachment, source.version);
      if (token !== version || request !== renderID || !panel.open) return;
      const projected = graphAPI.readingView(rawSource,saved.state);
      source = projected.source;
      cardFor = projected.cardFor;
      const state = projected.state;
      selected = cardFor.get(selected) || selected;
      active = cardFor.get(active) || active;
      observer?.disconnect();
      buttons = new Map();
      const location = paintedChapter === currentChapter
        ? {left:viewport.scrollLeft / scale, top:viewport.scrollTop / scale} : chapterViews.get(currentChapter);
      paintedChapter = currentChapter;
      evidence.hidden = true;
      evidence.replaceChildren();
      dismissCanvasMenu?.();
      list.replaceChildren();
      const svg = workspace.ownerDocument.createElementNS(ns, "svg");
      svg.classList.add("zcs-paragraph-wires");
      svg.setAttribute("aria-label", "段落连线");
      list.append(svg);
      for (const [i,tab] of Array.from(tabs.children).entries())
        tab.setAttribute("aria-pressed",String(i===currentChapter));
      const chapter = source.chapters[currentChapter-1];
      const sections = source.chapters.map((c,i)=>({id:i+1,section:"目录",text:c.title}));
      const chapterRows = {};
      if (!chapter) {
        for (const c of source.chapters) for (const node of c.nodes) for (const p of node.members || [node]) for (const edge of state.rows[p.id]?.links || []) {
          const from = source.paragraphs[edge.from-1]?.chapter;
          if (!from || from >= p.chapter) continue;
          const row = chapterRows[p.chapter] ||= {links:[]};
          if (!row.links.some(e=>e.from===from && e.type===edge.type)) row.links.push({...edge,from});
        }
      }
      const nodes = chapter?.nodes || sections;
      const edgeRows = graphAPI.chapterEdges(nodes,chapter ? state.rows : chapterRows);
      if (!chapter) for (const edge of edgeRows) {
        if (edge.type === "structure") edge.from = edge.to - 1;
      }
      const ranks = new Map(), cells = new Map();
      const levels = [], positions = new Map();
      for (const node of nodes) {
        const parents = edgeRows.filter(e => e.to === node.id);
        const level = parents.reduce((n,e)=>Math.max(n,ranks.get(e.from)+1),0);
        ranks.set(node.id,level);
        (levels[level] ||= []).push(node.id);
      }
      let slot = 0;
      for (const level of levels) {
        level.forEach((id,i)=>positions.set(id,slot+Math.floor(i/5)));
        slot += Math.ceil(level.length/5);
      }
      const layoutKey = "paragraphLayout."+attachment.libraryID+"."+attachment.key+"."+source.version+"."+currentChapter;
      function readOffsets() {
        try { return JSON.parse(view.manager.getPreference(layoutKey) || "{}") || {}; }
        catch { return {}; }
      }
      const offsets = readOffsets();
      function enableDrag(id,row) {
        const handle = row.firstElementChild;
        const offset = offsets[id] || {x:0,y:0};
        const move = () => { row.style.transform = "translate("+offset.x+"px,"+offset.y+"px)"; };
        move();
        handle.title = "拖动调整位置，单击打开";
        let start, suppress = false;
        handle.addEventListener("pointerdown",e=>{
          if (e.button !== 0 || !e.isPrimary) return;
          suppress = false;
          const box=row.getBoundingClientRect(), base=list.getBoundingClientRect();
          start={id:e.pointerId,x:e.clientX,y:e.clientY,dx:offset.x,dy:offset.y,
            minX:offset.x-(box.left-base.left)/scale,minY:offset.y-(box.top-base.top)/scale};
          handle.setPointerCapture(e.pointerId);
        });
        handle.addEventListener("pointermove",e=>{
          if (start?.id !== e.pointerId) return;
          const x=e.clientX-start.x,y=e.clientY-start.y;
          if (!suppress && Math.hypot(x,y)<5) return;
          suppress=true;
          row.classList.add("is-dragging");
          offset.x=Math.round(Math.max(start.minX,start.dx+x/scale));
          offset.y=Math.round(Math.max(start.minY,start.dy+y/scale));
          move();
          scheduleDraw();
        });
        handle.addEventListener("lostpointercapture",()=>{
          if (!start) return;
          start=null;
          row.classList.remove("is-dragging");
          if (suppress) view.manager.setPreference(layoutKey,JSON.stringify({...readOffsets(),[id]:offset}));
        });
        handle.addEventListener("click",e=>{
          if (suppress && e.detail) { e.preventDefault(); e.stopImmediatePropagation(); suppress=false; }
        },true);
      }
      function place(id, row) {
        enableDrag(id,row);
        const slot = positions.get(id);
        const col = slot % 4 + 1, band = Math.floor(slot/4);
        const stackKey = band + "/" + col;
        let stack = cells.get(stackKey);
        if (!stack) {
          stack = el("div");
          stack.className = "zcs-paragraph-column";
          stack.style.gridColumn = col;
          stack.style.gridRow = band+1;
          cells.set(stackKey,stack);
          list.append(stack);
        }
        stack.append(row);
      }
      for (const p of nodes) {
        if (!chapter) {
          const c = source.chapters[p.id-1], row = el("article"), button = el("button", c.title);
          button.type = "button";
          button.className = "zcs-chapter-card";
          button.append(el("small",c.nodes.length+" 段 · p."+c.nodes[0].parts[0].page+"–"+c.nodes.at(-1).parts.at(-1).page));
          button.onclick = () => switchChapter(p.id);
          row.append(button);
          buttons.set(p.id,button);
          place(p.id,row);
          continue;
        }
        const data = state.rows[p.id],
          row = el("article"),
          btn = el("button");
        row.dataset.size = graphAPI.cardSize(p);
        row.dataset.category = data?.category || "待分类";
        const number = el("span", "P" + p.id + " ");
        number.className = "zcs-paragraph-id";
        const summary = el("span");
        const category = el("strong", data?.category || "待分类");
        summary.append(category, " · ", data?.action || "待生成段落作用");
        summary.className = "zcs-paragraph-summary";
        btn.append(number, summary);
        btn.type = "button";
        btn.className = "zcs-paragraph-title";
        buttons.set(p.id, btn);
        const body = el("div");
        body.hidden = selected !== p.id;
        btn.setAttribute("aria-expanded", String(!body.hidden));
        btn.addEventListener("click", () => {
          const prev = buttons.get(selected);
          if (prev && prev !== btn) {
            prev.nextElementSibling.hidden = true;
            prev.setAttribute("aria-expanded", "false");
          }
          body.hidden = !body.hidden;
          selected = body.hidden ? null : p.id;
          btn.setAttribute("aria-expanded", String(!body.hidden));
          evidence.hidden = true;
          paintNeighborhood();
          if (!body.hidden) showDetail();
          scheduleDraw();
          if (!body.hidden) revealCard(p.id);
        });
        function showDetail() {
          if (body.childElementCount) return;
          for (const part of p.parts) {
            const jump = el("button", "原文 p." + part.page);
            jump.type = "button";
            jump.addEventListener("click", async () => {
              try {
                await graphAPI.call("focus_paper_paragraph", attachment, {
                  id: p.id,
                  page: part.page,
                  chapter:currentChapter,
                  version: source.version,
                });
                if (!host) panel.open = false;
              } catch (e) {
                status.textContent = e.message;
              }
            });
            body.append(jump);
          }
          if (p.groupKey) body.append(el("small","合并阅读 · P"+p.groupKey.split("-").join("、P")));
          body.append(el("h4", "原文"), el("blockquote",p.text));
          for (const kind of ["prose","graphic"]) {
            const material=(p.supplements || []).filter(n=>n.materialKind===kind);
            if (!material.length) continue;
            const extra = el("details");
            extra.open=kind==="prose";
            extra.append(el("summary",(kind==="prose"?"相关短段":"图注与邻近材料")+"（"+material.length+"）"));
            for (const n of material) {
              extra.append(el("p",n.text));
              for (const part of n.parts) {
                const jump=el("button","P"+n.id+" · 原文 p."+part.page);
                jump.onclick=async()=>{
                  try {
                    await graphAPI.call("focus_paper_paragraph",attachment,{version:source.version,id:n.id,page:part.page,chapter:undefined});
                    if (!host) panel.open=false;
                  } catch(e) {status.textContent=e.message;}
                };
                extra.append(jump);
              }
            }
            body.append(extra);
          }
          const figures = el("div");
          async function loadFigures() {
            try {
              const images = await graphAPI.figureImages(view, attachment, source, p);
              if (!row.isConnected) return;
              for (const image of images) {
                const figure = el("figure"), img = el("img");
                img.alt = image.label;
                img.src = image.url;
                const caption = el("figcaption",image.label + " ");
                const jump = el("button","原文 p."+image.page);
                const targetAttachment = attachment;
                jump.onclick = async () => {
                  try {
                    const reader = await global.Zotero.Reader.open(targetAttachment.id);
                    await reader._initPromise;
                    await reader.navigate({position:{pageIndex:image.page-1,rects:[image.bbox]}});
                    if (!host) panel.open=false;
                  } catch (error) { status.textContent=error.message; }
                };
                caption.append(jump);
                figure.append(img,caption);
                figures.append(figure);
              }
            } catch (e) { if (row.isConnected) status.textContent = "读取引用图像失败：" + e.message; global.Zotero.logError(e); }
          }
          body.append(figures);
          body.append(el("h4","AI 翻译"));
          const translationKey=graphAPI.translationKey(p), translated=saved.state.translations?.[translationKey];
          if (translated) body.append(formattedBlock("div",translated));
          else {
            const button=el("button",activeRequests.has(translationKey)?"翻译中…":"翻译本段");
            button.disabled=activeRequests.has(translationKey);
            button.onclick=async()=>{
              const pdf=attachment;
              activeRequests.add(translationKey); button.disabled=true; button.textContent="翻译中…";
              let message="";
              try { await graphAPI.translateCard(pdf,source,p); }
              catch(error) { message=error.message; }
              finally {
                activeRequests.delete(translationKey);
                if (attachment===pdf && panel.open) { await render(); if (message) status.textContent=message; }
              }
            };
            body.append(button);
          }
          body.append(el("h4", "AI 简析"));
          if (data?.detail) {
            body.append(formattedBlock("div",data.detail.guide));
            const qs = el("ul");
            for (const q of data.detail.questions) qs.append(formattedBlock("li",q));
            body.append(qs);
          } else if (data?.title) {
            const ask = el("button", "生成本段导读与问题");
            ask.type = "button";
            ask.addEventListener("click", () =>
              task(p.id).catch((e) => {
                status.textContent = e.message;
              }),
            );
            body.append(ask);
          }
          else body.append(el("p", "等待段落分析"));
          const pdf=attachment, fileVersion=source.version;
          const draftKey=[pdf.libraryID,pdf.key,fileVersion,p.id].join("/");
          const originalIds=new Set([p.id,...(p.members||[]).map(n=>n.id),...(p.supplements||[]).map(n=>n.id)]);
          body.append(el("h4","我的回答与补充"));
          async function submit(anchor,turn) {
            if (replyStates.get(turn.id)==="pending") return;
            replyStates.set(turn.id,"pending");
            try {
              await graphAPI.commentOnCard(pdf,fileVersion,anchor,turn,data?.detail);
              replyStates.delete(turn.id);
            } catch(e) {
              replyStates.set(turn.id,e.message);
              if (attachment===pdf) status.textContent=e.message;
            } finally { if (attachment===pdf && panel.open) await render(); }
          }
          for (const id of originalIds) for (const turn of saved.state.discussions?.[id] || []) {
            if (turn.question) body.append(setInline(el("small"),turn.question));
            body.append(formattedBlock("div",turn.text,"我："));
            if (turn.reply) body.append(formattedBlock("div",turn.reply,"GPT-6.1 Sol："));
            else {
              const pending=replyStates.get(turn.id)==="pending";
              const retry=el("button",pending?"正在追加评论…":"获取追加评论");
              retry.disabled=pending;
              retry.onclick=()=>submit({...p,id},turn);
              body.append(retry);
            }
          }
          const draft=replyDrafts.get(draftKey) || {text:"",question:""};
          const question=el("details"), choice=setInline(el("summary"),draft.question || "补充本段");
          const input=el("textarea"), send=el("button","保存并请 GPT-6.1 Sol 评论");
          question.className="zcs-card-questions";
          question.setAttribute("aria-label","回答哪一个问题");
          question.append(choice);
          for (const q of ["",...new Set([...(data?.detail?.questions || []),...(draft.question?[draft.question]:[])])]) {
            const option=setInline(el("button"),q || "补充本段");
            option.type="button";
            option.onclick=()=>{
              draft.question=q;
              replyDrafts.set(draftKey,draft);
              setInline(choice,q || "补充本段");
              question.open=false;
              choice.focus();
            };
            question.append(option);
          }
          input.placeholder="写下你的回答或补充";
          input.setAttribute("aria-label",input.placeholder);
          input.value=draft.text;
          send.disabled=!draft.text.trim();
          input.oninput=()=>{
            draft.text=input.value;
            replyDrafts.set(draftKey,draft); send.disabled=!draft.text.trim();
          };
          send.onclick=async()=>{
            if (!input.value.trim()) return;
            const turn={id:global.Zotero.Utilities.randomString(24),question:draft.question,text:input.value.trim()};
            send.disabled=true;
            replyDrafts.delete(draftKey);
            await submit(p,turn);
            if (replyStates.has(turn.id) && !(await graphAPI.load(pdf,fileVersion)).state.discussions?.[p.id]?.some(t=>t.id===turn.id)) {
              replyDrafts.set(draftKey,draft);
              if (attachment===pdf) await render();
            }
          };
          body.append(question,input,send);
          for (const edge of data?.links || []) {
            if (source.paragraphs[edge.from-1]?.skipGuide) continue;
            body.append(el("p", "P" + edge.from + " → P" + p.id + " · " + edge.reason));
            const fromChapter = source.paragraphs[edge.from-1]?.chapter;
            if (fromChapter && fromChapter !== currentChapter) {
              const jump = el("button","打开「"+source.chapters[fromChapter-1].title+"」P"+edge.from);
              jump.onclick = () => switchChapter(fromChapter,cardFor.get(edge.from) || edge.from);
              body.append(jump);
            }
          }
          void loadFigures();
        }
        row.append(btn, body);
        place(p.id,row);
        if (!body.hidden) showDetail();
      }
      for (const node of Object.values(saved.state.questionNodes || {})) {
        if (node.chapter!==currentChapter) continue;
        const pdf=attachment, data=source, card=el("article"), body=el("div");
        card.className="zcs-question-node"; card.dataset.questionId=node.id;
        card.style.left=node.x+"px"; card.style.top=node.y+"px";
        const title=el("button",node.turns[0]?.text || "新提问");
        title.className="zcs-question-title";
        body.hidden=collapsedQuestions.has(node.id);
        title.setAttribute("aria-expanded",String(!body.hidden));
        title.onclick=()=>{
          body.hidden=!body.hidden;
          title.setAttribute("aria-expanded",String(!body.hidden));
          if (body.hidden) collapsedQuestions.add(node.id); else collapsedQuestions.delete(node.id);
        };
        card.append(title,body); list.append(card); enableDrag(node.id,card);
        const input=el("textarea"), send=el("button","向段落 AI 提问"), result=el("output");
        const last=node.turns.at(-1), retry=last && !last.reply;
        for (const turn of node.turns) {
          body.append(formattedBlock("div",turn.text,"我："));
          if (turn.reply) body.append(formattedBlock("div",turn.reply,"段落 AI："));
          for (const ref of turn.sources || []) {
            const jump=el("button","P"+ref.id+" · p."+ref.pages.join("、"));
            jump.onclick=()=>graphAPI.call("focus_paper_paragraph",pdf,{version:data.version,id:ref.id}).catch(e=>{result.textContent=e.message;});
            body.append(jump);
          }
        }
        input.placeholder="输入问题，可检索整篇论文"; input.value=questionDrafts.get(node.id)||"";
        input.hidden=!!retry;
        input.oninput=()=>{questionDrafts.set(node.id,input.value);send.disabled=!input.value.trim();};
        const busy=activeRequests.has(node.id);
        input.disabled=busy; send.disabled=busy || (!retry && !input.value.trim());
        if (busy) send.textContent="正在回答…"; else if (retry) send.textContent="重试回答";
        body.append(input,send,result);
        send.onclick=async()=>{
          const turn=retry ? last : {id:global.Zotero.Utilities.randomString(24),text:input.value.trim()};
          if (!turn.text || activeRequests.has(node.id)) return;
          activeRequests.add(node.id); send.disabled=input.disabled=true; send.textContent="正在回答…";
          let errorMessage="";
          try { await graphAPI.askQuestion(pdf,data,node.id,turn); questionDrafts.delete(node.id); }
          catch(error) {errorMessage=error.message;}
          finally {
            activeRequests.delete(node.id);
            if (attachment===pdf && panel.open) {
              await render();
              if (errorMessage) status.textContent=errorMessage;
            }
          }
        };
      }
      const miniNodes = new Map();
      overview.replaceChildren();
      for (const id of buttons.keys()) {
        const rect = workspace.ownerDocument.createElementNS(ns,"rect");
        miniNodes.set(id,rect);
        overview.append(rect);
      }
      overview.append(bounds);
      function showEvidence(edge, trigger) {
        evidence.replaceChildren(el("strong", "P"+edge.from+" → P"+edge.to+" · "+graphAPI.relations[edge.type]), el("span",edge.reason));
        for (const [label,id] of [["起点",edge.sourceId],["终点",edge.targetId]]) {
          const page = source.paragraphs[id-1].parts[0].page;
          const button = el("button", label+"原文 · p."+page);
          button.type = "button";
          button.onclick = async () => {
            try {
              await graphAPI.call("focus_paper_paragraph",attachment,{ id, page, version:source.version });
              if (!host) panel.open = false;
            } catch (e) { status.textContent = e.message; }
          };
          evidence.append(button);
        }
        const dismiss = el("button", "收起依据");
        dismiss.onclick = () => { evidence.hidden = true; trigger.focus(); };
        evidence.append(dismiss);
        evidence.hidden = false;
        evidence.querySelector("button").focus({preventScroll:true});
      }
      const wires = edgeRows.map(edge => {
        const path = workspace.ownerDocument.createElementNS(ns,"path"), label = workspace.ownerDocument.createElementNS(ns,"text");
        path.dataset.kind = edge.type;
        if (!edge.main) path.setAttribute("stroke-dasharray","5 3");
        label.textContent = graphAPI.relations[edge.type] || (chapter ? "同章导览" : "章节顺序");
        const group = workspace.ownerDocument.createElementNS(ns,"g");
        group.append(path,label);
        let hit;
        if (chapter && edge.type !== "structure") {
          group.dataset.interactiveEdge = "";
          group.setAttribute("role","button");
          group.setAttribute("tabindex","0");
          group.setAttribute("aria-label","查看 P"+edge.from+" 到 P"+edge.to+" 的"+label.textContent+"依据");
          hit = workspace.ownerDocument.createElementNS(ns,"path");
          hit.classList.add("zcs-edge-hit");
          group.prepend(hit);
          group.addEventListener("click",() => showEvidence(edge,group));
          group.addEventListener("keydown",event => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              showEvidence(edge,group);
            }
          });
        }
        svg.append(group);
        return {edge,path,label,group,hit};
      });
      function paintNeighborhood() {
        const neighbors = new Set([selected]);
        for (const {edge,group} of wires) {
          const related = edge.type !== "structure" && (edge.from === selected || edge.to === selected);
          if (related) { neighbors.add(edge.from); neighbors.add(edge.to); }
          group.classList.toggle("is-muted", Boolean(chapter && selected && !related));
        }
        for (const [id,button] of buttons)
          button.parentElement.classList.toggle("is-muted", Boolean(chapter && selected && !neighbors.has(id)));
      }
      paintNeighborhood();
      function draw() {
        const transform=svg.getScreenCTM();
        if (!transform || !svg.clientWidth || !transform.a || !transform.d) return;
        // Cards are measured in viewport pixels; routes use this SVG's user coordinates.
        const rects = new Map();
        for (const [id,btn] of buttons) {
          const r=btn.parentElement.getBoundingClientRect();
          rects.set(id,{left:(r.left-transform.e)/transform.a,right:(r.right-transform.e)/transform.a,
            top:(r.top-transform.f)/transform.d,bottom:(r.bottom-transform.f)/transform.d,
            width:r.width/transform.a,height:r.height/transform.d});
        }
        overview.setAttribute("viewBox", "0 0 "+Math.max(list.offsetWidth,viewport.scrollWidth/scale)+" "+Math.max(list.offsetHeight,viewport.scrollHeight/scale));
        for (const [id,card] of rects) {
          const rect = miniNodes.get(id);
          rect.setAttribute("x",card.left);
          rect.setAttribute("y",card.top);
          rect.setAttribute("width",card.width);
          rect.setAttribute("height",card.height);
        }
        updateOverview();
        for (const {edge:e,path,label,hit} of wires) {
          const a = rects.get(e.from), b = rects.get(e.to);
          const x1 = a.right, x2 = b.left;
          const y1 = a.top+a.height/2, y2 = b.top+b.height/2;
          const mid = (x1+x2)/2;
          path.setAttribute("d", "M"+x1+" "+y1+" C"+mid+" "+y1+" "+mid+" "+y2+" "+x2+" "+y2+
            " m-6 -3 l6 3 -6 3");
          let labelY = (y1+y2)/2-6;
          if (x2 <= x1) {
            const start = a.bottom, end = b.top;
            const ax = a.left+a.width/2, bx = b.left+b.width/2;
            const channel = end-20;
            path.setAttribute("d","M"+ax+" "+start+" V"+channel+" H"+bx+" V"+end+" m-3 -6 l3 6 3 -6");
            labelY = channel-3;
          } else if (ranks.get(e.to) - ranks.get(e.from) > 1) {
            const lane = 16;
            path.setAttribute("d","M"+x1+" "+y1+" Q"+(x1+26)+" "+y1+" "+(x1+26)+" "+(y1-12)+
              " V"+(lane+8)+" Q"+(x1+26)+" "+lane+" "+(x1+34)+" "+lane+
              " H"+(x2-34)+" Q"+(x2-26)+" "+lane+" "+(x2-26)+" "+(lane+8)+
              " V"+(y2-12)+" Q"+(x2-26)+" "+y2+" "+x2+" "+y2+" m-6 -3 l6 3 -6 3");
            labelY = lane-3;
          }
          if (hit) hit.setAttribute("d", path.getAttribute("d"));
          label.setAttribute("x", mid); label.setAttribute("y", labelY);
        }
      }
      if (chapter && active) buttons.get(active)?.setAttribute("aria-current", "location");
      viewport.scrollTo((location?.left || 0) * scale,(location?.top || 0) * scale);
      drawCurrent = draw;
      observeCanvas();
      status.textContent = !source.chapters.length ? "此 PDF 未识别到可定位的正文或附录段落。" : chapter ? chapter.title+" · "+nodes.length+" 段 · 已导读 "+
        nodes.filter(p=>state.rows[p.id]?.detail).length+" 段"
        : source.chapters.length+" 个章节页签 · "+source.chapters.reduce((n,c)=>n+c.nodes.length,0)+" 个阅读段落";
      if (edgeRows.some(e=>e.type==="structure")) status.textContent += " · 灰色虚线表示篇章结构";
      if (source.empty.length) status.textContent += " · 无文本页 "+source.empty.join("、");

    }
    panel.addEventListener("toggle", async () => {
      if (host) return;
      reset();
      separate.disabled=float.disabled=true;
      if (!panel.open) { workspace.hidePopover(); windowOnOpen=generateOnOpen=false; return; }
      if (!windowOnOpen) workspace.showPopover();
      const token = version,
        epoch = view.contextEpoch;
      try {
        const context = view.context || (await view.refreshContext());
        const pdf = context?.attachmentID && (await global.Zotero.Items.getAsync(context.attachmentID));
        if (!pdf) throw Error("请选择有 PDF 附件的文献。");
        status.textContent = "正在定位段落…";
        const data = await graphAPI.sourceFor(pdf);
        if (token !== version || epoch !== view.contextEpoch || view.destroyed) return;
        attachment = pdf;
        modules.ResearchModels.activityListeners.add(showActivity);
        showActivity(pdf.id);
        separate.disabled=float.disabled=false;
        rawSource = source = data;
        buildTabs();
        graphAPI.listeners.add(changed);
        await render();
        if (token === version) {
          if (windowOnOpen) { windowOnOpen=false; openHost(true); }
          bindScroll();
          if (generateOnOpen) { generateOnOpen = false; await completeMissing(); }
        }
      } catch (e) {
        if (token === version) { status.textContent=e.message; if (windowOnOpen && !host) { windowOnOpen=false; workspace.showPopover(); } }
      }
    });
    return panel;
  }
  modules.ParagraphPanel = { mount, hosts };
})(globalThis);
