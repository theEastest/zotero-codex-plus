(function (global) {
  "use strict";
  const modules = global.ZoteroCodexModules ||= {};
  const claimFields = ["increment", "assumptions", "architecture", "limitations"];
  const labels = { increment: "基线与方法增量", assumptions: "数学与物理假设", architecture: "架构改动", limitations: "局限性" };

  function parseObject(text) {
    return JSON.parse(text.trim().replace(/^```(?:json)?\s*|\s*```$/giu, ""));
  }
  function escape(value) {
    return String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  }
  function citation(row) {
    if (!Number.isInteger(row.page) || row.page < 1 || !row.section?.trim() ||
        !row.quote_text?.trim() || !row.text?.trim()) throw new Error("Each conclusion or reply needs text, page, section and an exact quotation");
    return row.text + "\nPDF p." + row.page + " · " + row.section + "\n“" + row.quote_text + "”";
  }
  function buildGuide(result, linkFor) {
    if (!Array.isArray(result.questions) || result.questions.length < 2 || result.questions.length > 3 ||
        !/^mindmap\s*\n\s+\S/u.test(result.mindmap)) throw new Error("Expected a Mermaid mindmap and 2–3 questions");
    const annotations = [], sections = [];
    for (const field of claimFields) {
      if (!Array.isArray(result[field])) throw new Error("Missing guide section: " + field);
      const paragraphs = [];
      for (const row of result[field]) {
        const comment = "[AI] " + citation(row);
        annotations.push({ ...row, comment, color: modules.ResearchAnnotations.colors.conclusion });
        const link = linkFor?.(row.page, annotations.length - 1);
        paragraphs.push("<p>" + escape(comment).replaceAll("\n", "<br/>") +
          (link ? ' <a href="' + link + '">↗ PDF</a>' : "") + "</p>");
      }
      sections.push("<h3>" + labels[field] + "</h3>" + (paragraphs.join("") || "<p>未找到直接证据。</p>"));
    }
    if (!annotations.length) throw new Error("No supported method claims");
    for (const row of result.questions) {
      annotations.push({ ...row, comment: "[AI] " + citation(row), color: modules.ResearchAnnotations.colors.question });
    }
    const html = "<h2>方法创新分析</h2>" + sections.join("") + "<h2>思维导图</h2><pre>" + escape(result.mindmap) + "</pre>";
    return { annotations, html };
  }

  async function pdfSource(attachment) {
    const reader = global.Zotero.Reader._readers?.find(r => r.itemID === attachment.id && !r._isTabClosed)
      || await global.Zotero.Reader.open(attachment.id, undefined, { openInBackground: true });
    await reader._initPromise;
    const view = reader._internalReader._primaryView;
    await view.initializedPromise;
    const frame = view._iframeWindow, pdf = frame.PDFViewerApplication.pdfDocument;
    async function readPage(page) {
      if (!Number.isInteger(page) || page < 1 || page > pdf.numPages) throw new Error("Page outside this PDF: " + page);
      const utils = global.Cu || global.Components?.utils;
      const options = { pageIndex: page - 1 };
      const data = await pdf.getPageData(utils?.cloneInto ? utils.cloneInto(options, frame) : options);
      return { chars: data.chars, label: view._pageLabels?.[page - 1] };
    }
    async function text(page) {
      const { chars } = await readPage(page);
      return chars.map(c => (c.u || c.c || "") + (c.lineBreakAfter || c.paragraphBreakAfter ? "\n" : c.spaceAfter ? " " : "")).join("");
    }
    return { readPage, text, count: pdf.numPages };
  }

  // Cursor metadata contains a length and checksum. The editable text stays in Zotero.
  function revision(text) {
    let hash = 2166136261;
    for (let n = 0; n < text.length; n++) hash = Math.imul(hash ^ text.charCodeAt(n), 16777619);
    return [text.length, hash];
  }
  function cursorMatches(text, cursor) { return cursor && text.length === cursor[0] && revision(text)[1] === cursor[1]; }

  let running=0;
  async function execute(action, options) {
    running++;
    try { return await runAction(action, options); }
    finally { running--; }
  }
  async function runAction(action, { attachment, choices, manager, ensureCurrent, run, source, language }) {
    const zotero = global.Zotero;
    const engine = modules.ResearchAnnotations;
    const paper = source || await pdfSource(attachment);
    const cursorKey = "researchCursor." + attachment.libraryID + "." + attachment.key;
    const readCursor = () => JSON.parse(manager.getPreference(cursorKey) || "{}");
    function remember(key, comment) {
      const cursor = readCursor();
      cursor[key] = revision(comment);
      manager.setPreference(cursorKey, JSON.stringify(cursor));
    }
    if (action === "keyPassages") {
      const marks = engine.keyPassages(attachment);
      const instruction = "Select only important method, result or limitation passages. Skip bibliography, notices, captions and figure labels. A page may have no key passage. Choose passage_id from the supplied page passages. Return JSON {annotations:[{page,section,passage_id,text}]}. Use at most remaining entries per physical page and avoid existing quotes. Never rewrite or reconstruct the source. Give the actual section and explain significance in " + language + ".";
      let added = 0, readable = false;
      const warnings = new Set(), skipped=new Map();
      const segmenter=new Intl.Segmenter(undefined,{granularity:"sentence"});
      for (let start = 1; start <= paper.count; start += 4) {
        const pages = [];
        for (let page = start; page <= Math.min(paper.count, start + 3); page++) {
          ensureCurrent();
          const existing = marks.filter(row => row.page === page).map(row => row.quote);
          if (existing.length >= 2) continue;
          const text = await paper.text(page);
          if (text.trim()) {
            // Preserve soft line breaks inside a sentence while segmenting the model input.
            const flat=text.replace(/[-‐][ \t]*\r?\n[ \t]*/gu,"").replace(/\s+/gu," ").trim();
            const passages=Array.from(segmenter.segment(flat),(s,i)=>({id:page+"."+ (i+1),quote:s.segment.trim()}));
            pages.push({page,passages,remaining:2-existing.length,existing});
          }
        }
        if (!pages.length) continue;
        readable = true;
        const response = await modules.ResearchModels.runModels(choices, instruction, {pages},
          run || ((choice, prompt) => modules.ResearchModels.infer(manager, choice, prompt)));
        ensureCurrent();
        if (response.reviewError) warnings.add(response.reviewError);
        const rows = parseObject(response.answer).annotations;
        if (!Array.isArray(rows)) throw Error("Expected an annotations array");
        const pageData=new Map();
        for (const row of rows) {
          ensureCurrent();
          const evidence=pages.find(p=>p.page===row?.page);
          const quote=row?.passage_id==null ? row?.quote_text :
            evidence?.passages.find(p=>p.id===row.passage_id)?.quote;
          const page=evidence?.page || "?";
          if (!evidence || !quote?.trim() || !row.section?.trim() || !row.text?.trim()) {
            skipped.set(page,(skipped.get(page)||0)+1);
            continue;
          }
          const spec={...row,quote_text:quote};
          spec.comment="[AI] "+citation(spec);
          spec.color=engine.colors.conclusion;
          if (!pageData.has(page)) pageData.set(page,await paper.readPage(page));
          try {
            const keys=await engine.createAnnotations(zotero,attachment,[spec],()=>pageData.get(page),ensureCurrent,true);
            for (const key of keys) remember(key,zotero.Items.getByLibraryAndKey(attachment.libraryID,key).annotationComment);
            added+=keys.length;
          } catch (error) {
            if (error.code!=="PDF_QUOTE_LOCATION") throw error;
            skipped.set(page,(skipped.get(page)||0)+1);
          }
        }
      }
      if (!readable && !marks.length) throw Error("PDF has no searchable text. Add a local OCR layer and retry.");
      return "已检查全文，新增 " + added + " 条关键批注。" +
        (skipped.size ? "\n跳过无法核实原文位置或引用信息的候选：" + [...skipped].map(([p,n])=>"第 "+p+" 页 "+n+" 条").join("、")+"。" : "") + (warnings.size ? "\n复核未完成：" + [...warnings].join("、") : "");
    }
    const records = engine.listThreads(attachment);
    const initialCursor = readCursor();
    const pending = records.filter(r => (r.comment.trim() || (r.color === engine.colors.user && r.quote_text)) &&
      !cursorMatches(r.comment, initialCursor[r.annotation_key]));
    if (action === "discuss" && !pending.length) return "没有新增评论。";
    const selectedPages = action === "discuss" ? [...new Set(pending.flatMap(r =>
      [r.page - 1, r.page, r.page + 1].filter(p => p >= 1 && p <= paper.count)))].sort((a,b) => a-b) :
      Array.from({ length: paper.count }, (_, i) => i + 1);
    const pages = [];
    for (const page of selectedPages) {
      ensureCurrent();
      pages.push({ page, text: await paper.text(page) });
    }
    if (!pages.some(p => p.text.trim())) throw new Error("PDF has no searchable text. Add a local OCR layer and retry.");
    const instruction = (action === "guide" ?
      "Return JSON with increment, assumptions, architecture, limitations (each an array of claims), mindmap (Mermaid mindmap source), questions (2–3 prompts). Compare to the actual baseline. Empty arrays indicate missing evidence. Map labels must follow supported claims." :
      "Answer each changed annotation in its original context. Return JSON with replies array. Include the annotation_key on each reply.") +
      " Each claim, question or reply has text, page (physical, 1-based), section (number or actual heading), quote_text (verbatim unique passage on that page). Answer in " + language + ".";
    ensureCurrent();
    const evidence = action === "discuss" ? { pages, comments: pending.map(({ annotation_key, page, comment, quote_text }) =>
      ({ annotation_key, page, comment, quote_text })) } : { pages };
    const response = await modules.ResearchModels.runModels(choices, instruction, evidence, run || ((choice, prompt) =>
      modules.ResearchModels.infer(manager, choice, prompt)));
    ensureCurrent();
    const result = parseObject(response.answer);
    const review = response.reviewError ? "\n复核未完成：" + response.reviewError : response.review ? "\n独立复核：\n" + response.review : "";
    if (action === "guide") {
      const { annotations } = buildGuide(result);
      if (!attachment.parentID) throw new Error("Attach this PDF to a bibliographic item before creating its guide note");
      const keys = await engine.createAnnotations(zotero, attachment, annotations, paper.readPage, async annotationKeys => {
        ensureCurrent();
        const library = attachment.libraryID === zotero.Libraries.userLibraryID ? "library" :
          "groups/" + zotero.Groups.getGroupIDFromLibraryID(attachment.libraryID);
        const { html } = buildGuide(result, (page, index) => "zotero://open-pdf/" + library + "/items/" +
          encodeURIComponent(attachment.key) + "?page=" + page + "&amp;annotation=" + encodeURIComponent(annotationKeys[index]));
        const content = html + (review ? "<p>" + escape(review) + "</p>" : "");
        const parent = zotero.Items.get(attachment.parentID);
        if (parent.getNotes().some(id => zotero.Items.get(id).getNote() === content)) return;
        const note = new zotero.Item("note");
        note.libraryID = attachment.libraryID;
        note.parentID = attachment.parentID;
        note.setNote(content);
        await note.save();
      });
      keys.forEach((key, i) => {
        if (zotero.Items.getByLibraryAndKey(attachment.libraryID, key).annotationComment === annotations[i].comment) {
          remember(key, annotations[i].comment);
        }
      });
      const method = claimFields.map(field => labels[field] + "\n" +
        (result[field].map(citation).join("\n\n") || "未找到直接证据。")).join("\n\n");
      return [method, result.mindmap, result.questions.map(citation).join("\n\n")].join("\n\n") + review;
    }
    const replies = result.replies;
    if (!Array.isArray(replies) || replies.length !== pending.length ||
        new Set(replies.map(r => r.annotation_key)).size !== replies.length) throw new Error("Incomplete reply set");
    const prepared = [];
    for (const reply of replies) {
      const row = pending.find(r => r.annotation_key === reply.annotation_key);
      if (!row || !selectedPages.includes(reply.page)) throw new Error("Reply references an unrelated annotation or page");
      const text = citation(reply);
      engine.locateQuote((await paper.readPage(reply.page)).chars, reply.page, reply.quote_text);
      prepared.push({ row, text });
    }
    for (const { row, text } of prepared) {
      ensureCurrent();
      const cursor = readCursor()[row.annotation_key];
      const prefix = cursor && row.comment.slice(0, cursor[0]);
      const userOffset = cursorMatches(prefix || "", cursor) ? prefix.length : undefined;
      await engine.appendReply(zotero, attachment, { annotation_key: row.annotation_key, expected_comment: row.comment,
        userOffset, append_text: text, new_color: engine.colors.reply });
      remember(row.annotation_key, zotero.Items.getByLibraryAndKey(attachment.libraryID, row.annotation_key).annotationComment);
    }
    return prepared.map(entry => entry.text).join("\n\n") + review;
  }

  const api = { get busy() { return running>0; }, pdfSource, buildGuide, execute };
  modules.ResearchGuide = api;
  if (typeof module !== "undefined") module.exports = api;
})(globalThis);
