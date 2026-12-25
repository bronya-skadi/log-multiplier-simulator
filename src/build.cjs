/* Builds the two self-contained pages: node src/build.cjs
 * index.html is Chinese, en.html is English. In the sources, ⟦中文¦English⟧ marks a translated string. */
const fs = require("fs"), path = require("path");
const read = (f) => fs.readFileSync(path.join(__dirname, f), "utf8").replace(/\r\n/g, "\n");
const CJK = /[\u3000-\u303f\u4e00-\u9fff\uff00-\uffef]/;

const core = read("core.js").replace(/^if \(typeof module.*\n/m, "");
const source = read("template.html").replace("/*__CORE__*/", () => core).replace("/*__UI__*/", () => read("ui.js"));

for (const [file, lang] of [["index.html", 1], ["en.html", 2]]) {
  let html = source.replace(/⟦([^¦⟧]*)¦([^⟧]*)⟧/g, (...m) => m[lang]);
  if (/[⟦¦⟧]/.test(html)) throw new Error("unpaired translation marker");
  if (lang === 2) {
    // the source comments are in Chinese; leave them out of the English page
    html = html.replace(/\/\*[\s\S]*?\*\//g, (c) => (CJK.test(c) ? "" : c)).replace(/[ \t]*\/\/[^\n]*/g, (c) => (CJK.test(c) ? "" : c));
    const left = html.split("\n").filter((l) => CJK.test(l) && !l.includes('href="index.html"'));
    if (left.length) throw new Error("untranslated text: " + left[0]);
  }
  if (/<(script|link|img)[^>]+(src|href)=/.test(html)) throw new Error("external resource found");
  fs.writeFileSync(path.join(__dirname, "..", file), html);
  console.log(file, Math.round(Buffer.byteLength(html) / 1024) + " KB");
}
