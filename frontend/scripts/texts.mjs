// Reads every text a user may see out of the source of the interface and of the server.
// node scripts/texts.mjs           what is missing in src/i18n/en.json and de.json, or no longer used
// node scripts/texts.mjs --prune   also removes what is no longer used
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { keyOf } from "../src/i18n/key.js";

const require = createRequire(import.meta.url), parser = require("@babel/parser"), traverse = require("@babel/traverse").default;
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), SRC = path.join(ROOT, "src");
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
const TURKISH = /[ÇĞİÖŞÜçğıöşü]/, WORD = /[A-Za-zÇĞİÖŞÜçğıöşü]{2}/;
const hasJsx = (n) => { let f = false; const go = (x) => { if (!x || f) return; if (Array.isArray(x)) return x.forEach(go); if (typeof x !== "object" || !x.type) return; if (x.type.startsWith("JSX")) { f = true; return; } for (const k in x) if (k !== "loc") go(x[k]); }; go(n); return f; };
const glue = (n) => n.type === "StringLiteral" ? n.value : n.type === "TemplateLiteral" ? n.quasis.map((q, i) => q.value.cooked + (i < n.expressions.length ? "{0}" : "")).join("") : n.type === "BinaryExpression" && n.operator === "+" ? glue(n.left) + glue(n.right) : "{0}";
const isText = (n) => n.type === "StringLiteral" || n.type === "TemplateLiteral" || (n.type === "BinaryExpression" && n.operator === "+" && (isText(n.left) || isText(n.right)));

// What is no text for a user: identifiers, CSS, addresses, units and formulas without a word
const NAMES = new Set(fs.readFileSync(path.join(SRC, "components/cad/Icon.jsx"), "utf8").length ? Object.keys(require("lucide-react")) : []);
const CSS = /(^|\s)(flex|grid|rounded|border|absolute|relative|fixed|shrink-0|(text|bg|h|w|px|py|mt|mb|ml|mr|hover|min-w|max-w|gap|leading|font)-\S+)(\s|$)/;
const CODE = /^Escape$|^\(?(pointer|max-width|max-height): |-\[|gl_|bool |discard|anyPiece|vClipPosition|https?:|^\/|^\{0\}\/|\w\/\w+\/|^[\w{}-]+\.\w+$|void main|url\(|rgba?\(|^#|sans-serif|monospace|@media|^\w+\/[\w.+-]+$|^[.\w]+(,\.\w+)+$|data-|<\/|&\w+$|^\w+="|fill="|\w=\{0\}&|\(\?|\\[sdw]|^'/;
const SEEN = /^(\[*)?(child|jsx|@title|@placeholder|@label|@aria-label|\.(l|label|title|tip|msg|name|n|text|note|head)|log\(\)|num\(\)|freeName\(\)|\.(rows|steps|table|notes|cols))$/;
const HIDDEN = /^(@className|@data-testid|@testid|@icon|@id|@type|@k|compare|key|\[*Set\(\)|test|\[?member|includes\(\)|SwitchCase|=fillStyle|\.icon|\w*EventListener\(\)|py:(compare|get|einsum|Subscript|startswith|Dict|zip|Assign)|py:)$/;
const SMALL = /(^|[^\p{L}])(dk|sn|dev|ve|en|az|bu|su|no|ya|da|de|ki|ile|iç|dış)(?![\p{L}])/u;
// Turkish words too short, or in capitals, to be told from the code by their look
const SHORT = /(^|[^\p{L}'.])(Ad|Alt|Ana|Ara|Boy|Cep|Dik|Dil|En|Gri|Ham|Kap|Kat|Kes|Kol|Mil|No|Not|Ok|Oy|Pah|Pim|Poz|Sac|Sar|Sil|Sol|Son|Su|Tek|Tel|Toz|Var|Yay|Yer|Yok|Yol|Zar)(?!\p{L})/u, PLAIN = /(^|[^\p{L}'.])([Pp]aso|taraf|okundu|basamak|kademe|tepkisi|benim|davransın|İzlenecek|derinlik|[Kk]ontrol|uydurma|gizlendi|budar|yatay|simetrik|kaydedildi|silindi|verildi|modele|kuruldu|nesne|orta|kopya|modelden|delikten|arka|keskin|kullanma|paydan|olmaz|torna|freze|birimsiz|ikisini|birini|evet|litre|Devir|devir|Dalma|pay|Arkada|Kilit|Saydam|Hedef|Geometri|hacmi|Hareket|Elle|Kilitli|Donuk|Eksen|Kenar|Bozuk|Eleman|Beton|serbest|tarih|saat|uzunluk|alan|yan|kesme|delik|milin|uzun|profil|kesiti)(?!\p{L})/u, CAPITALS = /^(TOLERANSLAR|TASARIM|ONAY|KONTROL|MALZEME|TANIM|SAYFA|SOL|ALT|ARKA|Beton|BUKMEKALIBI|KESMEKALIBI|dk|sn|BLOK|TASLAK|MODEL [23]B|(1|dev|m|mm|l|cm³)\/(dk|dak)|mm\/(dev|diş|sn))$/;
function isShown(k, why) {
  const W0 = [...why];
  if (/^[a-z]+-\d+$/.test(k)) return false;
  if (CAPITALS.test(k) || (PLAIN.test(k) && !W0.every((w) => HIDDEN.test(w) && !["@k", "[member", "member"].includes(w) || /^(\.type|compare|.*Set\(\)|\.dialog|.*includes\(\))$/.test(w)) && !/_|="|\w=\{/.test(k) && !(W0.join() === "member" && !/ /.test(k))) || (SHORT.test(k) && !/_|\w\/\w+\//.test(k)) || (TURKISH.test(k) && !/-\[|\\|=\{|<\w/.test(k) && /(\p{Ll}{3,}[ ,)]+){3}/u.test(k))) return true;
  if (/^çğıöşü/.test(k)) return false; // a list of letters
  const core = k.replace(/\{\d+\}/g, " ").trim(), W = [...why];
  if (CSS.test(k) || CODE.test(k)) return false;
  if (TURKISH.test(core)) return true;
  if (!/[a-z]{3}/.test(core) && !SMALL.test(core)) return false;
  if (W.every((w) => HIDDEN.test(w))) return false;
  const seen = W.some((w) => SEEN.test(w));
  if (NAMES.has(k) && !seen) return false;
  if (!/\s/.test(core)) return seen ? !/^[a-z]+[A-Z_]|^[a-z]{1,3}$|^[a-z]+\d*$/.test(core) || W.includes("child") || W.includes("jsx") || k !== core : /^[A-ZÇĞİÖŞÜ][a-z]+$/.test(core);
  return true;
}

export function texts() {
  const out = new Map();
  const add = (s, file, why) => {
    if (/<\/\w/.test(s)) { for (const x of s.replace(/<style[\s\S]*?<\/style>/g, "").split(/<[^>]*>/)) if (/[^{\d}\s]/.test(x)) add(x, file, "child"); return; } // the HTML of a report
    if (why === "opts()") { for (const x of s.split(/\s+/)) if (/^\w+:[^{]/.test(x)) add(x.split(":")[1].replace(/\{0\}.*/, "").replace(/_/g, " "), file, "child"); else if (!/[{:]/.test(s)) add(x.replace(/_/g, " "), file, "child"); return; }
    if (/^\s*(\{0\})?(\w+:[^\s:]+(\s+|$))+$/.test(s) && !/https?:|\{\d*\}:/.test(s)) { for (const x of s.replace("{0}", "").trim().split(/\s+/)) add(x.split(":")[1].replace(/_/g, " "), file, "child"); return; } // the options of a command
    const k = keyOf(s); if (!WORD.test(k.replace(/\{\d+\}/g, ""))) return; const o = out.get(k) || { files: new Set(), why: new Set() }; o.files.add(path.basename(file)); o.why.add(why); out.set(k, o); };
  for (const f of walk(SRC).filter((x) => /\.jsx?$/.test(x) && !/\.test\.js$|projpics|[\\/]i18n[\\/]/.test(x))) {
    const ast = parser.parse(fs.readFileSync(f, "utf8"), { sourceType: "module", plugins: ["jsx"] });
    const why = (p) => {
      const q = p.parentPath, n = q.node;
      if (n.type === "JSXAttribute") return `@${n.name.name}`;
      if (n.type === "JSXExpressionContainer") return q.parent.type === "JSXAttribute" ? `@${q.parent.name.name}` : "child";
      if (n.type === "ObjectProperty") return p.key === "key" ? "key" : `.${n.key.name || n.key.value}`;
      if (n.type === "CallExpression" || n.type === "NewExpression") return `${n.callee.name || n.callee.property?.name || n.callee.object?.callee?.name}()`;
      if (["ConditionalExpression", "LogicalExpression", "TemplateLiteral"].includes(n.type)) return p.key === "test" ? "test" : why(q);
      if (n.type === "BinaryExpression") return n.operator === "+" ? why(q) : "compare";
      if (n.type === "ArrayExpression") return `[${why(q)}`.slice(0, 40);
      if (n.type === "MemberExpression") return "member";
      return n.type === "AssignmentExpression" ? `=${n.left.property?.name || n.left.name}` : n.type === "VariableDeclarator" ? `=${n.id.name}` : n.type;
    };
    const visit = (p) => {
      if (/^(Import|Export)/.test(p.parent.type)) return;
      if (p.parent.type === "BinaryExpression" && p.parent.operator === "+" && isText(p.parent)) return;
      if (!isText(p.node)) return;
      add(glue(p.node), f, why(p));
    };
    traverse(ast, {
      StringLiteral: visit, TemplateLiteral: visit, BinaryExpression: visit,
      "JSXElement|JSXFragment"(p) {
        let run = "", any = false;
        const end = () => { if (any) add(run, f, "jsx"); run = ""; any = false; };
        for (const c of p.node.children) {
          if (c.type === "JSXText") { const L = c.value.split(/\r?\n/), t = L.map((l, i) => { if (i) l = l.replace(/^[ \t]+/, ""); if (i < L.length - 1) l = l.replace(/[ \t]+$/, ""); return l; }).filter(Boolean).join(" "); if (t) { run += t; any = true; } }
          else if (c.type === "JSXExpressionContainer") { const e = c.expression; if (e.type === "JSXEmptyExpression") continue; if (hasJsx(e)) end(); else run += isText(e) ? glue(e) : "{0}"; }
          else end();
        }
        end();
      },
    });
  }
  for (const [s, file, why] of JSON.parse(execFileSync("python3", [path.join(ROOT, "scripts", "texts.py")], { encoding: "utf8", maxBuffer: 1e8 }))) add(s, file, `py:${why}`);
  for (const [k, o] of out) if (!isShown(k, o.why)) out.delete(k);
  return out;
}

// Compares the source with the two dictionaries: { missing, unused } by language
export const DICTS = Object.fromEntries(["en", "de"].map((l) => [l, path.join(SRC, "i18n", `${l}.json`)]));
export function compare() {
  const T = texts();
  return Object.fromEntries(Object.entries(DICTS).map(([l, f]) => { const d = JSON.parse(fs.readFileSync(f, "utf8")); return [l, { missing: [...T.keys()].filter((k) => !(k in d)), unused: Object.keys(d).filter((k) => !T.has(k)) }]; }));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const R = compare(), prune = process.argv.includes("--prune");
  for (const [l, r] of Object.entries(R)) {
    console.log(`${l}: ${r.missing.length} missing, ${r.unused.length} no longer used${prune ? " (removed)" : ""}`);
    r.missing.forEach((k) => console.log(`  + ${JSON.stringify(k)}`));
    r.unused.forEach((k) => console.log(`  - ${JSON.stringify(k)}`));
    if (prune) { const d = JSON.parse(fs.readFileSync(DICTS[l], "utf8")), gone = new Set(r.unused); fs.writeFileSync(DICTS[l], `${JSON.stringify(Object.fromEntries(Object.entries(d).filter(([k]) => !gone.has(k))), null, 2)}\n`); }
  }
  process.exitCode = Object.values(R).some((r) => r.missing.length) ? 1 : 0;
}
