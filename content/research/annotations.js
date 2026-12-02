(function (global) {
  "use strict";

  const colors = Object.freeze({
    conclusion: "#ffd400", question: "#a28ae5", user: "#2ea8e5", reply: "#5fb236",
  });

  function normalize(value) {
    return value.normalize("NFKC").toLowerCase().replace(/[\s\u00ad]/gu, "");
  }

  // Offsets refer to native Zotero PDF glyphs. Their rects are already in PDF user space.
  function locationError(message) {
    const error=new Error(message);
    error.code="PDF_QUOTE_LOCATION";
    return error;
  }
  function locateQuote(chars, page, quote) {
    if (!Number.isInteger(page) || page < 1) throw new Error("A physical PDF page (1-based) is required");
    const needle = normalize(quote.replace(/[-‐]\s*\r?\n\s*/gu, ""));
    if (!needle) throw new Error("An original PDF quotation is required");
    const matches = new Map();
    for (const joinHyphens of [false, true]) {
      let text = "";
      const offsets = [];
      chars.forEach((glyph, index) => {
        let part = normalize(glyph.u || glyph.c || "");
        if (joinHyphens && (glyph.lineBreakAfter || glyph.paragraphBreakAfter)) part = part.replace(/[-‐]$/u, "");
        text += part;
        for (let i = 0; i < part.length; i++) offsets.push(index);
      });
      let at = text.indexOf(needle);
      while (at >= 0) {
        const start = offsets[at];
        const end = offsets[at + needle.length - 1];
        matches.set(start + "/" + end, { start, end });
        at = text.indexOf(needle, at + 1);
      }
    }
    if (!matches.size) throw locationError("Quotation missing on PDF page " + page);
    if (matches.size !== 1) throw locationError("Ambiguous quotation on PDF page " + page +
      "; provide more context. Candidate glyph offsets: " + [...matches.values()].map(m => m.start).join(", "));
    const { start, end } = matches.values().next().value;
    const rects = [];
    let line = null;
    for (let i = start; i <= end; i++) {
      const glyph = chars[i];
      const r = glyph.rect;
      if (Array.isArray(r) && r.length === 4 && r.every(Number.isFinite) && r[2] > r[0] && r[3] > r[1]) {
        line = line ? [Math.min(line[0], r[0]), Math.min(line[1], r[1]),
          Math.max(line[2], r[2]), Math.max(line[3], r[3])] : [...r];
      }
      else if (normalize(glyph.u || glyph.c || "")) {
        throw locationError("Missing glyph coordinates on PDF page " + page);
      }
      if (line && (glyph.lineBreakAfter || glyph.paragraphBreakAfter || i === end)) {
        rects.push(line);
        line = null;
      }
    }
    if (!rects.length) throw locationError("No highlight coordinates on PDF page " + page);
    return { position: { pageIndex: page - 1, rects }, offset: start };
  }

  function listThreads(attachment, { since_timestamp, filter_color } = {}) {
    const since = since_timestamp ? Date.parse(since_timestamp) : -Infinity;
    if (Number.isNaN(since)) throw new Error("Invalid since_timestamp");
    return attachment.getAnnotations().map(item => {
      const position = JSON.parse(item.annotationPosition);
      return {
        annotation_key: item.key, attachment_key: attachment.key, type: item.annotationType,
        page: position.pageIndex + 1, page_label: item.annotationPageLabel,
        quote_text: item.annotationText || "", comment: item.annotationComment || "",
        color: item.annotationColor, modified: item.dateModified.replace(" ", "T") + "Z",
        position,
      };
    }).filter(thread => Date.parse(thread.modified) >= since && (!filter_color || thread.color === filter_color));
  }

  const keyTag = "zotero-codex:key-passage";
  function keyPassages(attachment) {
    return attachment.getAnnotations().filter(item => item.hasTag(keyTag)).map(item => ({
      page: JSON.parse(item.annotationPosition).pageIndex + 1, quote: item.annotationText
    }));
  }

  async function createAnnotations(zotero, attachment, annotations, readPage, afterCreate, keyMode = false) {
    if (!Array.isArray(annotations) || !annotations.length) throw new Error("Provide annotations");
    const pages = new Map();
    const prepared = [];
    for (const spec of annotations) {
      if (!Object.values(colors).includes(spec.color) || !spec.comment?.trim() ||
          (spec.type && spec.type !== "highlight")) throw new Error("Invalid highlight color, type or comment");
      if (!Number.isInteger(spec.page) || spec.page < 1) throw new Error("Invalid physical PDF page");
      if (!pages.has(spec.page)) pages.set(spec.page, await readPage(spec.page));
      const { chars, label } = pages.get(spec.page);
      const { position, offset } = locateQuote(chars, spec.page, spec.quote_text);
      const sortIndex = [String(position.pageIndex).padStart(5, "0"), String(offset).padStart(6, "0"), "00000"].join("|");
      prepared.push({ position, sortIndex, type: "highlight", text: spec.quote_text,
        comment: spec.comment, color: spec.color, pageLabel: label || String(spec.page) });
    }
    return zotero.DB.executeTransaction(async () => {
      const existing = listThreads(attachment);
      const tagged = keyMode ? keyPassages(attachment) : [];
      const keys = [];
      for (const data of prepared) {
        const page = data.position.pageIndex + 1;
        if (keyMode && (tagged.filter(row => row.page === page).length >= 2 ||
            existing.some(row => JSON.stringify(row.position) === JSON.stringify(data.position)))) continue;
        const prior = existing.find(row => (row.comment === data.comment || row.comment.startsWith(data.comment + "\n")) &&
          (row.color === data.color || row.color === colors.reply) &&
          JSON.stringify(row.position) === JSON.stringify(data.position));
        if (prior) { keys.push(prior.annotation_key); continue; }
        // saveFromJSON opens its own transaction. Use native Items here so the
        // entire batch commits together, including its duplicate checks.
        const item = new zotero.Item("annotation");
        item.libraryID = attachment.libraryID;
        item.parentID = attachment.id;
        item.annotationType = data.type;
        item.annotationColor = data.color;
        item.annotationText = data.text;
        item.annotationComment = data.comment;
        item.annotationPageLabel = data.pageLabel;
        item.annotationSortIndex = data.sortIndex;
        item.annotationPosition = JSON.stringify(data.position);
        if (keyMode) item.addTag(keyTag);
        await item.save({ skipSelect: true });
        if (keyMode) tagged.push({ page });
        const key = item.key;
        keys.push(key);
        existing.push({ comment: data.comment, color: data.color, position: data.position, annotation_key: key });
      }
      if (afterCreate) await afterCreate(keys);
      return keys;
    });
  }

  async function appendReply(zotero, attachment, { annotation_key, append_text, new_color, expected_comment, userOffset }) {
    if (!append_text?.trim() || (new_color && !Object.values(colors).includes(new_color))) throw new Error("Invalid reply");
    return zotero.DB.executeTransaction(async () => {
      const item = zotero.Items.getByLibraryAndKey(attachment.libraryID, annotation_key);
      if (!item || item.parentID !== attachment.id || !item.isAnnotation()) throw new Error("Unknown annotation in this PDF");
      const current = item.annotationComment || "";
      const reply = "[AI] " + append_text.trim().replace(/^\[AI\]\s*/u, "");
      if (current === reply || current.endsWith("\n\n" + reply)) return item.key;
      if (expected_comment !== undefined && expected_comment !== current) throw new Error("Annotation changed; read the latest comment");
      let prior = current && !/^\[(AI|User)\]/u.test(current) ? "[User] " + current : current;
      if (userOffset > 0 && userOffset < current.length) {
        const appended = current.slice(userOffset).trim();
        if (appended && !appended.startsWith("[User]")) prior = current.slice(0, userOffset) + "\n\n[User] " + appended;
      }
      item.annotationComment = [prior, reply].filter(Boolean).join("\n\n");
      if (new_color) item.annotationColor = new_color;
      await item.save();
      return item.key;
    });
  }

  const api = { colors, keyPassages, locateQuote, createAnnotations, listThreads, appendReply };
  (global.ZoteroCodexModules ||= {}).ResearchAnnotations = api;
  if (typeof module !== "undefined") module.exports = api;
})(globalThis);
