const test = require("node:test");
const assert = require("node:assert/strict");
const lib = require("../content/research/library.js");
test("library matches normalized DOI but keeps different arXiv versions and similar titles as candidates", () => {
  const title = "A woven grid for invented tiles";
  const paper = { paper_id: "arxiv:0000.00001v2", doi: "https://doi.org/10.0000/grid", title, arxiv_id: "0000.00001v2" };
  const row = { key: "LOCAL", title, grams: lib.bigrams(title), doi: "10.0000/grid", arxiv: "0000.00001v1" };
  assert.deepEqual(lib.match(paper, [row]), { exists: false, candidates: [{key: "LOCAL", title}] });
  assert.equal(lib.match(paper, [{...row, arxiv: paper.arxiv_id}]).exists, true);
  assert.equal(lib.match(paper, [{...row, arxiv: ""}]).exists, true);
  assert.equal(lib.match({...paper, doi: "", arxiv_id: ""}, [row]).exists, false);
  assert.equal(lib.arxivID("arXiv:0000.00001v2"), paper.arxiv_id);
});
test("Semantic Scholar returns an open PDF and topic metadata without credentials", async () => {
  const urls = [];
  global.Zotero = { HTTP: { request: async (_, url) => {
    urls.push(new URL(url));
    return {response: {data: [{paperId: "fixture", title: "Woven imaginary tiles", authors: [{name: "Example Author"}],
      fieldsOfStudy: ["Synthetic topic"], openAccessPdf: {url: "https://example.invalid/fixture.pdf"}, publicationDate: "2026-01-02"}]}};
  } }, Items: { getAll: async () => [] } };
  const [paper] = await lib.search({query: "tiles", source: "s2", limit: 2, date_from: "2026-01-01"}, 1);
  assert.equal(urls[0].searchParams.get("publicationDateOrYear"), "2026-01-01:");
  assert.equal(paper.paper_id, "s2:fixture");
  assert.equal(paper.pdf_url, "https://example.invalid/fixture.pdf");
  assert.equal(paper.exists, false);
  assert.deepEqual(paper.tags, ["Synthetic topic"]);
});
