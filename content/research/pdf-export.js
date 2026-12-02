(function (global) {
  "use strict";

  // Paint only printable markup. Links and forms retain their normal PDF behavior.
  function paintAppearances(pdf, lib) {
    const name = lib.PDFName.of;
    for (const page of pdf.getPages()) {
      const annotations = page.node.Annots();
      if (!annotations) continue;
      const painted = [];
      for (let i = 0; i < annotations.size(); i++) {
        const annotation = annotations.lookup(i);
        const type = annotation.get(name("Subtype"))?.toString();
        if (["/Link", "/Widget"].includes(type)) continue;
        const appearance = annotation.lookupMaybe(name("AP"), lib.PDFDict)?.get(name("N"));
        const stream = appearance && pdf.context.lookup(appearance);
        if (!stream?.dict) continue;
        const rect = annotation.lookup(name("Rect")).asRectangle();
        const bbox = stream.dict.lookup(name("BBox")).asRectangle();
        const matrix = stream.dict.lookupMaybe(name("Matrix"), lib.PDFArray);
        const [a, b, c, d, e, f] = matrix ? matrix.asArray().map(v => v.asNumber()) : [1, 0, 0, 1, 0, 0];
        const corners = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([dx, dy]) => {
          const x = bbox.x + bbox.width * dx;
          const y = bbox.y + bbox.height * dy;
          return [a * x + c * y + e, b * x + d * y + f];
        });
        const xx = corners.map(p => p[0]), yy = corners.map(p => p[1]);
        const width = Math.max(...xx) - Math.min(...xx), height = Math.max(...yy) - Math.min(...yy);
        if (!width || !height) continue;
        const sx = rect.width / width, sy = rect.height / height;
        const key = page.node.newXObject("Markup", appearance);
        page.pushOperators(lib.pushGraphicsState(),
          lib.concatTransformationMatrix(sx, 0, 0, sy, rect.x - sx * Math.min(...xx), rect.y - sy * Math.min(...yy)),
          lib.drawObject(key), lib.popGraphicsState());
        painted.push(i);
      }
      const paintedRefs = new Set(painted.map(i => annotations.get(i)));
      for (let i = 0; i < annotations.size(); i++) {
        const annotation = annotations.lookup(i);
        if (annotation.get(name("Subtype"))?.toString() === "/Popup" &&
            paintedRefs.has(annotation.get(name("Parent")))) painted.push(i);
      }
      for (const i of painted.sort((a, b) => b - a)) annotations.remove(i);
    }
  }

  async function appendSummary(pdf, records, doc) {
    if (!records.length) return;
    const canvas = doc.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
    canvas.width = 1190;
    canvas.height = 1684;
    const ctx = canvas.getContext("2d");
    const left = 86, width = canvas.width - left * 2;
    let y = 0, pageNumber = 0;
    function begin() {
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = "#202124";
      ctx.font = "bold 36px sans-serif";
      ctx.fillText("导读与批注  /  Q&A", left, 90);
      ctx.font = "22px sans-serif";
      ctx.fillText(String(++pageNumber), canvas.width - left, 90);
      y = 154;
    }
    async function flush() {
      const image = await pdf.embedPng(canvas.toDataURL("image/png"));
      pdf.addPage([595, 842]).drawImage(image, { x: 0, y: 0, width: 595, height: 842 });
    }
    async function line(text) {
      if (y > canvas.height - 86) { await flush(); begin(); }
      ctx.fillStyle = "#202124";
      ctx.font = "24px sans-serif";
      ctx.fillText(text, left, y);
      y += 36;
    }
    begin();
    for (const record of records) {
      if (y > canvas.height - 200) { await flush(); begin(); }
      ctx.fillStyle = record.color || "#808080";
      ctx.fillRect(left - 21, y - 22, 10, 28);
      await line("PDF " + record.page + "  ·  " + record.type);
      for (const paragraph of [record.quote_text, record.comment].filter(Boolean).join("\n").split(/\r?\n/u)) {
        let buffer = "";
        for (const char of paragraph) {
          if (buffer && ctx.measureText(buffer + char).width > width) { await line(buffer); buffer = ""; }
          buffer += char;
        }
        await line(buffer);
      }
      y += 20;
    }
    await flush();
  }

  async function exportPdf(attachment, outputPath, mode = "embedded") {
    if (!["embedded", "flattened"].includes(mode)) throw new Error("Unknown export mode");
    const { Zotero, IOUtils, PathUtils } = global;
    if (!attachment?.isPDFAttachment() || !await attachment.fileExists()) throw new Error("PDF attachment is unavailable");
    if (!/\.pdf$/iu.test(outputPath)) throw new Error("Choose a PDF output filename");
    if (await IOUtils.exists(outputPath)) throw new Error("Choose a new filename to preserve existing files");
    const tmp = await IOUtils.createUniqueFile(PathUtils.parent(outputPath), ".zotero-export.pdf", 0o600);
    try {
      await Zotero.PDFWorker.export(attachment.id, tmp, true);
      const records = global.ZoteroCodexModules.ResearchAnnotations.listThreads(attachment);
      // Some readers decode Unicode popup text but render it with a Latin-only font.
      // Keep the native popup text selectable, with a visible copy in the appendix.
      if (mode === "flattened" || records.some(row => /[^\x00-\x7f]/u.test(row.comment))) {
        const pdf = await global.PDFLib.PDFDocument.load(new Uint8Array(await IOUtils.read(tmp)));
        if (mode === "flattened") paintAppearances(pdf, global.PDFLib);
        await appendSummary(pdf, records, Zotero.getMainWindow().document);
        await IOUtils.write(tmp, await pdf.save());
      }
      await IOUtils.move(tmp, outputPath, { noOverwrite: true });
      return { output_path: outputPath, mode };
    }
    finally { await IOUtils.remove(tmp, { ignoreAbsent: true }); }
  }

  const api = { exportPdf, paintAppearances, appendSummary };
  (global.ZoteroCodexModules ||= {}).ResearchExport = api;
  if (typeof module !== "undefined") module.exports = api;
})(globalThis);
