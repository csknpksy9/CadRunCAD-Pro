// The report of an analysis as one HTML file that opens anywhere and prints well.
import { modelName } from "./spaces";
import { evalFormula, namesOf, refName } from "./solid";
import { material, PROPS } from "./materials";
import { LEVELS, OPTS, PAIR, TYPES, defOf, heldBy, loadFits } from "./studies";
import { FIELDS, LOW_IS_BAD, at, frameName, ramp, scaleOf, show, shown } from "./results";

const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const table = (head, rows) => `<table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;

// What an item says of itself: "1000 N, yüze dik"
export function itemText(doc, list, it) {
  const D = defOf(list, it), out = [];
  for (const d of D.params) {
    const v = it[d.k] ?? d.d;
    if (d.when && !d.when(it)) continue;
    if (d.t === "refs") out.push(it.refs?.length ? `${it.refs.length} ${it.refs.every((r) => r.f) ? "yüz" : it.refs.every((r) => r.e) ? "kenar" : "yer"}` : d.none || "yer seçilmemiş");
    else if (d.t === "dir") out.push(v ? `${d.l.toLowerCase()}: ${refName(v, doc)}` : d.none || "");
    else if (d.t === "sel") out.push(d.o.find(([k]) => k === v)?.[1] || v);
    else if (d.t === "bool") { if (v) out.push(d.l.toLowerCase()); } else if (v !== "" && v != null && !(d.t === "num" && v === 0)) out.push(`${d.l}: ${typeof v === "number" ? show(v, 6) : v}`);
  }
  return out.filter(Boolean).join(", ");
}
// The headline numbers of a result: [label, value, unit]
export function headline(r) {
  const s = r.summary, L = [];
  if (r.type === "harmonic") L.push(["En çok titrediği frekans", show(s.at), "Hz"]);
  if (s.vm != null) L.push(["En yüksek gerilme (von Mises)", show(s.vm), "MPa"], ["En büyük yer değiştirme", show(s.disp), "mm"]);
  if (s.reached === false) L.push(["Taşınabilen yük payı", `%${show(s.share * 100, 3)}`, ""]);
  if (s.peeq != null) L.push(["En büyük kalıcı uzama", `%${show(s.peeq * 100, 3)}`, ""], ["Akan hacim", `%${show(s.yielded * 100, 3)}`, ""]);
  if (s.left != null) L.push(["Yük kalkınca kalan yer değiştirme", show(s.left), "mm"]);
  if (s.rubbed != null && s.rubbed > 0) L.push(["Sürtünmeyle taşınan kuvvet", show(s.rubbed), "N"]);
  if (r.type === "drop") L.push(["Çarpma hızı", show(s.speed), "m/s"], ["En büyük çarpma kuvveti", show(s.force), "N"], ["Yerde kalma süresi", show(s.touch), "ms"], ["Geri sıçrama hızı", show(Math.max(0, s.back)), "m/s"]);
  if (s.fos != null) L.push([s.peeq != null ? "Kopmaya göre en düşük emniyet" : "En düşük emniyet katsayısı", shown("fos", s.fos), ""]);
  if (s.life != null) L.push(["En kısa ömür", shown("life", s.life), s.life < 1e12 ? "çevrim" : ""], ["Yorulma emniyeti", shown("fsafe", s.fsafe), ""]);
  if (r.type === "modal") L.push(["İlk titreşim frekansı", show(s.hz[0]), "Hz"]);
  if (s.factors) L.push(["Burkulma katsayısı", show(s.factors[0]), ""]);
  if (r.type === "thermal") L.push(["En yüksek sıcaklık", show(s.tmax), "°C"], ["En düşük sıcaklık", show(s.tmin), "°C"]);
  return L;
}
export function reportHtml({ doc, bodies, study, r, shots, stale }) {
  const s = r.summary, used = [...new Set(bodies.map((b) => b.mat))], size = LEVELS.find(([k]) => k === (study.mesh.level || "medium"))[1];
  const legend = (q) => {
    const sc = scaleOf(r, q.key, q.view.frame, q.view), n = q.view.bands || 12, C = ramp(q.view.ramp, n, LOW_IS_BAD.has(q.key)), [label, unit] = FIELDS[q.key];
    return `<div class="legend"><b>${esc(label)}${unit ? ` (${esc(unit)})` : ""}</b>${C.map((c, i) => `<div><i style="background:rgb(${c.join()})"></i>${esc(shown(q.key, at((i + 1) / n, sc)))}</div>`).reverse().join("")}<div><i></i>${esc(shown(q.key, sc.lo))}</div></div>`;
  };
  const items = (list) => study[list].filter((q) => !q.skip && (list !== "loads" || loadFits(study.type, q.kind)));
  const opts = OPTS[study.type].filter((d) => !d.when || d.when(study.opts)).map((d) => { const v = study.opts[d.k] ?? d.d; return [d.l, d.t === "sel" ? d.o.find(([k]) => k === String(v))?.[1] ?? v : d.t === "bool" ? (v ? "Evet" : "Hayır") : d.t === "heat" ? doc.studies.find((q) => q.id === v)?.name || "Yok" : show(+v, 6)]; });
  const o = study.opts, bend = o.large && !o.shell && study.type === "static", yields = o.plastic && !o.shell && ["static", "drop"].includes(study.type);
  const meet = bodies.length > 1 && !o.shell && study.type !== "drop", touch = study.type === "static" && meet && (study.contact === "contact" || items("pairs").some((q) => q.kind === "contact"));
  const how = `${study.type === "drop" ? "Zamana göre adım adım" : bend || yields ? "Yükü adım adım artıran" : touch ? "Temaslı" : "Doğrusal"}, ${yields ? "kalıcı şekil değiştirmeli, " : ""}${bend ? "büyük" : "küçük"} yer değiştirmeli`;
  return `<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>${esc(modelName(doc))}: ${esc(study.name)}</title><style>
body{font:14px/1.5 system-ui,"Segoe UI",sans-serif;color:#1b2230;max-width:960px;margin:32px auto;padding:0 20px}h1{font-size:24px;margin:0}h2{font-size:17px;margin:28px 0 8px;border-bottom:1px solid #d5dae2;padding-bottom:4px}
table{border-collapse:collapse;width:100%;font-size:13px;margin:6px 0}th,td{border-bottom:1px solid #e3e7ed;padding:5px 8px;text-align:left}th{color:#5a6474;font-weight:600}.key{display:flex;flex-wrap:wrap;gap:12px;margin:14px 0}.key div{border:1px solid #d5dae2;border-radius:6px;padding:8px 14px}.key span{display:block;font-size:12px;color:#5a6474}.key b{font-size:20px}
figure{margin:14px 0;display:flex;gap:14px;align-items:center;break-inside:avoid;flex-wrap:wrap}figure img{width:720px;max-width:100%;border-radius:4px}figcaption{width:100%;font-weight:600}.legend{font-size:12px}.legend i{display:inline-block;width:20px;height:14px;margin-right:6px;vertical-align:-2px}.legend b{display:block;max-width:180px;margin-bottom:4px}.note{background:#fff6e0;border-left:3px solid #e0a000;padding:6px 10px;margin:6px 0}@media print{body{margin:0}}
</style></head><body><h1>${esc(study.name)}</h1><p>${esc(modelName(doc))} · ${esc(TYPES[study.type].label)} · ${new Date().toLocaleString("tr")}</p>
${stale ? '<p class="note">Model veya analiz bu sonuçtan sonra değişti. Rapordaki sayılar eski duruma aittir.</p>' : ""}
<div class="key">${headline(r).map(([l, v, u]) => `<div><span>${esc(l)}</span><b>${esc(v)}</b> ${esc(u)}</div>`).join("")}</div>
${(r.notes || []).map((n) => `<p class="note">${esc(n)}</p>`).join("")}
<h2>Sonuç görüntüleri</h2>${shots.map((q) => `<figure><figcaption>${esc(FIELDS[q.key][0])}${q.frame ? `, ${esc(q.frame)}` : ""}</figcaption><img src="${q.src}" alt="">${r.type === "modal" || r.type === "buckling" ? "" : legend(q)}</figure>`).join("")}
${r.type === "modal" ? `<h2>Titreşim biçimleri</h2>${table(["Biçim", "Frekans (Hz)", "Kütle payı X", "Kütle payı Y", "Kütle payı Z"], r.frames.map((f, i) => [i + 1, show(f.value, 5), ...f.part.map((p) => `%${show(+(p * 100).toFixed(1))}`)]))}` : ""}
${r.type === "buckling" ? `<h2>Burkulma katsayıları</h2>${table(["Biçim", "Yük katsayısı"], r.frames.map((f, i) => [i + 1, show(f.value, 5)]))}<p>Katsayı, uygulanan yükün kaç katında burkulmanın başlayacağını söyler. Kusursuz geometri varsayıldığı için gerçek parça daha erken burkulur.</p>` : ""}
${s.bodies?.length > 1 ? `<h2>Gövdeler</h2>${table(["Gövde", "Gerilme (MPa)", "Yer değiştirme (mm)", "Emniyet"], s.bodies.map((b) => [bodies.find((q) => q.b.id === b.id)?.b.name || b.id, show(b.vm), show(b.disp), b.fos == null ? "-" : shown("fos", b.fos)]))}` : ""}
${s.reactions?.length ? `<h2>Mesnet tepkileri (N)</h2>${table(["Mesnet", "X", "Y", "Z", "Bileşke"], s.reactions.map((q) => [q.name, ...q.f.map((v) => show(v)), show(Math.hypot(...q.f))]))}` : ""}
<h2>Malzemeler</h2>${table(["Özellik", ...used], PROPS.filter(([k]) => used.some((m) => material(doc, m)?.[k])).map(([k, l, u]) => [`${l}${u ? ` (${u})` : ""}`, ...used.map((m) => show(material(doc, m)?.[k] || null))]))}<p>${bodies.map((q) => `${esc(q.b.name)}: ${esc(q.mat)}`).join("; ")}</p>
${heldBy(study.type) && items("fixtures").length ? `<h2>Mesnetler</h2>${table(["Ad", "Tür", "Ayrıntı"], items("fixtures").map((q) => [q.name, defOf("fixtures", q).label, itemText(doc, "fixtures", q)]))}` : ""}
${items("loads").length ? `<h2>Yükler</h2>${table(["Ad", "Tür", "Ayrıntı"], items("loads").map((q) => [q.name, defOf("loads", q).label, itemText(doc, "loads", q)]))}` : ""}
${meet ? `<h2>Parçalar arası</h2>${table(["Ad", "Ayrıntı"], [["Değen yüzler", `${PAIR.params[1].o.find(([k]) => k === study.contact)?.[1]}${touch && study.contact === "contact" ? `, sürtünme katsayısı ${show(evalFormula(study.mu ?? 0, namesOf(doc)))}` : ""}`], ...items("pairs").map((q) => [q.name, itemText(doc, "pairs", q)])])}` : ""}
<h2>Ağ ve hesap</h2>${table(["", ""], [["Eleman", `${s.elements.toLocaleString("tr")} ${s.thick ? "üç düğümlü kabuk üçgeni" : "on düğümlü dörtyüzlü"}`], ["Düğüm", s.nodes.toLocaleString("tr")], ["Sıklık", `${size}, ortalama boy ${show(s.size, 3)} mm`], ["Hacim / kütle", `${show(s.volume, 5)} mm³ / ${show(s.mass)} kg`], ...(s.error != null ? [["Tahmini gerilme hatası", `%${show(s.error * 100, 2)}`]] : []), ...opts])}
<p>${how} sonlu eleman hesabı. Malzeme değerleri aksi girilmedikçe yaklaşık tipik değerlerdir. Can güvenliğini ilgilendiren tasarımlarda sonuç, yetkili bir mühendis tarafından ve deneyle doğrulanmalıdır.</p></body></html>`;
}
