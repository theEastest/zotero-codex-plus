(function (global) {
  "use strict";
  const modules = global.ZoteroCodexModules ||= {};
  const str = { type: "string" }, integer = { type: "integer" };
  const strings = { type: "array", items: str };
  const color = { enum: Object.values(modules.ResearchAnnotations.colors) };
  function object(properties, required) { return { type: "object", properties, required, additionalProperties: false }; }
  function tool(name, description, properties, required) {
    return { type: "function", name, description, inputSchema: object(properties, required) };
  }
  const highlight = object({ page: integer, quote_text: str, comment: str, color, type: { enum: ["highlight"] } },
    ["page", "quote_text", "comment", "color"]);
  const edge = object({from:integer,type:{enum:["inherit","contrast","experiment","peer"]},reason:str},["from","type","reason"]);
  const node = object({id:integer,groupKey:str,mergeInto:integer,title:str,category:{enum:modules.ParagraphGraph.categories},action:{type:"string",minLength:1,maxLength:15},links:{type:"array",items:edge},
    detail:object({guide:str,questions:strings},["guide","questions"])},["id"]);
  const paragraphTools = [
    tool("read_paper_paragraphs","Read numbered paragraphs and existing analysis in PDF reading order; use the returned chapter number to filter out page furniture, then follow next_start. Returns attachment version and graph revision.",{item_key:str,chapter:integer,start:integer,limit:integer},["item_key"]),
    tool("draft_paragraph_analysis","Use the user's feature-specific primary model, reasoning effort and optional reviewer to propose adjacent short paragraph merge decisions (merge, pass chapter), functional card labels (labels), graph edges with labels (graph), or node guidance (node) for a paragraph range. Review then save.",{item_key:str,chapter:integer,version:str,start:integer,limit:integer,feature:{enum:["graph","node","labels","merge"]}},["item_key","version","start","limit","feature"]),
    tool("save_paragraph_analysis","Validate forward links and merge a batch of paragraph nodes or guides into this attachment's Zotero child note. Use the last revision.",{item_key:str,version:str,revision:integer,rows:{type:"array",items:node}},["item_key","version","revision","rows"]),
    tool("focus_paper_paragraph","Scroll the Zotero reader to a paragraph's actual glyph rectangles on its physical PDF page.",{item_key:str,version:str,id:integer,page:integer,chapter:integer},["item_key","version","id"])
  ];
  const definitions = [
    ...paragraphTools,
    tool("search_new_papers", "Search latest papers and check the current Zotero library for duplicates.",
      { query: str, source: { enum: ["arxiv", "s2"] }, limit: integer, date_from: str, date_to: str }, ["query"]),
    tool("import_paper_to_zotero", "Import a search result with its PDF, metadata and subject tags.",
      { paper_id: str, pdf_url: str, collection_key: str, tags: strings }, ["paper_id"]),
    tool("create_pdf_annotations", "Highlight unique quotations at 1-based physical PDF pages in the current attachment.",
      { item_key: str, annotations: { type: "array", items: highlight } }, ["item_key", "annotations"]),
    tool("get_annotation_threads", "Read annotation text and turns including edits, optionally filtered by timestamp and color.",
      { item_key: str, since_timestamp: str, filter_color: color }, ["item_key"]),
    tool("update_annotation_comment", "Append an AI reply to a current PDF annotation. Supply the comment you read to detect concurrent edits.",
      { annotation_key: str, append_text: str, new_color: color, expected_comment: str }, ["annotation_key", "append_text"]),
    tool("export_annotated_pdf", "Export this attachment with all comments to a new PDF file.",
      { item_key: str, output_path: str, mode: { enum: ["embedded", "flattened"] } }, ["item_key", "output_path"]),
  ];
  async function call(name, args, context) {
    if (!context?.libraryID) throw new Error("Select a Zotero library first");
    if (name === "search_new_papers") return modules.ResearchLibrary.search(args, context.libraryID);
    if (name === "import_paper_to_zotero") return modules.ResearchLibrary.importPaper(args, context.libraryID);
    const zotero = global.Zotero;
    const attachment = context.attachmentID && await zotero.Items.getAsync(context.attachmentID);
    if (!attachment?.isPDFAttachment() || attachment.libraryID !== context.libraryID ||
        (args.item_key && ![context.itemKey, attachment.key].includes(args.item_key))) throw new Error("Tool must target the selected PDF");
    if (paragraphTools.some(tool=>tool.name===name)) return modules.ParagraphGraph.call(name,attachment,args);
    const engine = modules.ResearchAnnotations;
    switch (name) {
      case "get_annotation_threads": return engine.listThreads(attachment, args);
      case "update_annotation_comment": return engine.appendReply(zotero, attachment, args);
      case "create_pdf_annotations": {
        const source = await modules.ResearchGuide.pdfSource(attachment);
        return engine.createAnnotations(zotero, attachment, args.annotations, source.readPage);
      }
      case "export_annotated_pdf": return modules.ResearchExport.exportPdf(attachment, args.output_path, args.mode);
      default: throw new Error("Unknown tool");
    }
  }
  modules.ResearchTools = { definitions, call };
})(globalThis);
