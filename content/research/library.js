(function (global) {
  "use strict";
  const modules = global.ZoteroCodexModules ||= {};
  const fields = "title,authors,abstract,externalIds,openAccessPdf,url,publicationDate,year,venue,fieldsOfStudy";
  const cache = new Map();
  let imports = Promise.resolve();

  function cleanDOI(value = "") { return value.trim().replace(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)/iu, "").toLowerCase(); }
  function arxivID(text) {
    return String(text).match(/(?:arxiv(?:\.org\/(?:abs|pdf)\/|:\s*))([a-z.-]+\/\d{7}|\d{4}\.\d{4,5})(v\d+)?/iu)?.slice(1).join("") || "";
  }
  function bigrams(title) {
    const s = title.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
    return new Set(Array.from({length: Math.max(1, s.length - 1)}, (_, i) => s.slice(i, i + 2)));
  }
  function similarity(a, b) {
    let shared = 0;
    for (const token of a) if (b.has(token)) shared++;
    return 2 * shared / (a.size + b.size);
  }
  function match(paper, catalog) {
    const doi = cleanDOI(paper.doi), grams = bigrams(paper.title);
    const candidates = [];
    for (const row of catalog) {
      const arxiv = paper.arxiv_id && row.arxiv;
      const versionConflict = arxiv && paper.arxiv_id !== row.arxiv;
      if ((row.paperIDs || []).includes(paper.paper_id) || (!versionConflict && doi && doi === row.doi) || (arxiv && paper.arxiv_id === row.arxiv)) {
        return { exists: true, item_key: row.key, candidates: [] };
      }
      if (similarity(grams, row.grams) >= 0.83) candidates.push({ key: row.key, title: row.title });
    }
    return { exists: false, candidates };
  }
  async function catalog(libraryID) {
    const items = await global.Zotero.Items.getAll(libraryID, true);
    return items.filter(i => i.isRegularItem()).map(item => {
      const title = item.getField("title");
      return { key: item.key, title, paperIDs: Array.from(String(item.getField("extra") || "").matchAll(/^Research source: (.+)$/gmu), m => m[1]), grams: bigrams(title), doi: cleanDOI(item.getField("DOI") || ""),
        arxiv: arxivID([item.getField("url"), item.getField("extra"), "arXiv:" + (item.getField("archiveID") || "")].join("\n")) };
    });
  }
  async function request(url, xml) {
    const response = await global.Zotero.HTTP.request("GET", url, { responseType: xml ? "document" : "json", timeout: 45000 });
    return response.response;
  }
  function parseAtom(document) {
    const list = (el, name) => [...el.getElementsByTagNameNS("*", name)];
    return list(document, "entry").map(entry => {
      const value = name => list(entry, name)[0]?.textContent?.replace(/\s+/gu, " ").trim() || "";
      const id = arxivID(value("id"));
      if (!id) throw new Error("Unexpected arXiv response: " + value("title"));
      return { paper_id: "arxiv:" + id, arxiv_id: id, title: value("title"), doi: value("doi"),
        abstract: value("summary"), authors: list(entry, "author").map(a => list(a, "name")[0]?.textContent).filter(Boolean),
        date: value("published").slice(0, 10), url: "https://arxiv.org/abs/" + id, pdf_url: "https://arxiv.org/pdf/" + id,
        tags: list(entry, "category").map(c => c.getAttribute("term")).filter(Boolean) };
    });
  }
  function parseS2(data) {
    return { paper_id: "s2:" + data.paperId, title: data.title, authors: (data.authors || []).map(a => a.name),
      abstract: data.abstract || "", doi: data.externalIds?.DOI || "", arxiv_id: data.externalIds?.ArXiv || "",
      date: data.publicationDate || String(data.year || ""), tags: data.fieldsOfStudy || [], venue: data.venue || "",
      url: data.url, pdf_url: data.openAccessPdf?.url || "" };
  }
  const arxivURL = "https://export.arxiv.org/api/query?", s2URL = "https://api.semanticscholar.org/graph/v1/paper/";
  async function search({ query, source = "arxiv", limit = 10, date_from = "", date_to = "" }, libraryID) {
    if (!query?.trim() || !["arxiv", "s2"].includes(source) || !Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error("Invalid paper query");
    for (const date of [date_from, date_to]) if (date && !/^\d{4}-\d\d-\d\d$/u.test(date)) throw new Error("Use YYYY-MM-DD");
    if (date_from && date_to && date_from > date_to) throw new Error("Invalid date interval");
    let papers;
    if (source === "arxiv") {
      let q = query.trim().split(/\s+/u).map(word => 'all:"' + word.replace(/["\\]/gu, "") + '"').join(" AND ");
      if (date_from || date_to) q += " AND submittedDate:[" + (date_from || "1991-01-01").replaceAll("-", "") + "0000 TO " +
        (date_to || new Date().toISOString().slice(0, 10)).replaceAll("-", "") + "2359]";
      papers = parseAtom(await request(arxivURL + new URLSearchParams({ search_query: q, max_results: limit,
        sortBy: "submittedDate", sortOrder: "descending" }), true));
    }
    else {
      const params = new URLSearchParams({ query, fields, sort: "publicationDate:desc" });
      if (date_from || date_to) params.set("publicationDateOrYear", date_from + ":" + date_to);
      papers = ((await request(s2URL + "search/bulk?" + params)).data || []).slice(0, limit).map(parseS2);
    }
    const local = await catalog(libraryID);
    for (const paper of papers) {
      if (!paper.tags.length) paper.tags = [query.trim()];
      cache.set(paper.paper_id, paper);
      if (cache.size > 500) cache.delete(cache.keys().next().value);
    }
    return papers.map(p => ({ ...p, ...match(p, local) }));
  }
  async function metadata(id) {
    if (cache.has(id)) return cache.get(id);
    if (id.startsWith("arxiv:")) {
      const [paper] = parseAtom(await request(arxivURL + new URLSearchParams({ id_list: id.slice(6) }), true));
      if (paper) return paper;
    }
    if (id.startsWith("s2:")) return parseS2(await request(s2URL + encodeURIComponent(id.slice(3)) + "?fields=" + fields));
    throw new Error("Unrecognized paper ID");
  }

  function enrich(item, paper, zotero) {
    const fields = { title: paper.title, abstractNote: paper.abstract, date: paper.date,
      url: paper.url, DOI: paper.doi };
    if (item.itemType === "journalArticle") fields.publicationTitle = paper.venue;
    for (const [field, value] of Object.entries(fields)) {
      if (value && !item.getField(field) && zotero.ItemFields.isValidForType(zotero.ItemFields.getID(field), item.itemTypeID)) {
        item.setField(field, value);
      }
    }
    const extra = item.getField("extra") || "";
    const identifiers = ["Research source: " + paper.paper_id, paper.arxiv_id && "arXiv: " + paper.arxiv_id]
      .filter(line => line && !extra.split(/\r?\n/u).includes(line));
    if (identifiers.length) item.setField("extra", [extra, ...identifiers].filter(Boolean).join("\n"));
    if (!item.getCreators().length && paper.authors.length) {
      item.setCreators(paper.authors.map(name => zotero.Utilities.cleanAuthor(name, "author")));
    }
  }
  async function importOne({ paper_id, pdf_url, collection_key, tags = [] }, libraryID) {
    const zotero = global.Zotero;
    let collection = collection_key && zotero.Collections.getByLibraryAndKey(libraryID, collection_key);
    if (collection_key && !collection) throw new Error("Unknown target collection");
    const paper = await metadata(paper_id);
    const duplicate = match(paper, await catalog(libraryID));
    const item = duplicate.exists ? zotero.Items.getByLibraryAndKey(libraryID, duplicate.item_key) :
      new zotero.Item(paper.paper_id.startsWith("arxiv:") ? "preprint" : "journalArticle");
    if (!duplicate.exists) item.libraryID = libraryID;
    const url = pdf_url || paper.pdf_url;
    if (!/^https?:\/\//iu.test(url)) throw new Error("No public PDF URL available");
    const known = await zotero.Items.getAsync(item.id ? item.getAttachments() : []);
    let present;
    for (const file of known) {
      if (!file.isPDFAttachment()) continue;
      const attachmentURL = file.getField("url");
      const sameUnlabelledVersion = !attachmentURL && !paper.arxiv_id && item.itemType !== "preprint";
      if ((attachmentURL === url || sameUnlabelledVersion) && await file.fileExists()) {
        present = file;
        break;
      }
    }
    if (!item.id || !present) {
      // Download and verify the actual file before creating a parent or changing the collection.
      const tmp = await global.IOUtils.createUniqueFile(global.PathUtils.tempDir, "research-paper.pdf", 0o600);
      try {
        await zotero.HTTP.download(url, tmp);
        const bytes = await global.IOUtils.read(tmp, { maxBytes: 1024 });
        if (!String.fromCharCode(...bytes).includes("%PDF-")) throw new Error("Download did not contain a PDF");
        if (!item.id) {
          enrich(item, paper, zotero);
          await item.saveTx();
        }
        const attachment = await zotero.Attachments.importFromFile({ file: tmp, parentItemID: item.id, title: paper.title, url,
          contentType: "application/pdf" });
        attachment.setField("url", url);
        await attachment.saveTx();
      }
      finally { await global.IOUtils.remove(tmp, { ignoreAbsent: true }); }
    }
    if (duplicate.exists) enrich(item, paper, zotero);
    for (const tag of new Set([...paper.tags, ...tags])) if (tag.trim()) item.addTag(tag.trim());
    if (!collection && paper.tags[0]) {
      const topic = paper.tags[0];
      collection = zotero.Collections.getByLibrary(libraryID).find(c => c.name === topic);
      if (!collection) {
        collection = new zotero.Collection();
        collection.libraryID = libraryID;
        collection.name = topic;
        await collection.saveTx();
      }
    }
    if (collection) item.addToCollection(collection.id);
    await item.saveTx();
    return { item_key: item.key, existed: duplicate.exists, collection_key: collection?.key || "", tags: item.getTags().map(t => t.tag) };
  }
  function importPaper(args, libraryID) {
    const result = imports.then(() => importOne(args, libraryID));
    imports = result.catch(() => {});
    return result;
  }
  const api = { search, importPaper, match, bigrams, parseS2, arxivID };
  modules.ResearchLibrary = api;
  if (typeof module !== "undefined") module.exports = api;
})(globalThis);
