// Values of the fields a text can hold, written %<name>%: date, saat, ad (drawing), uzunluk:<id>, alan:<id> and title block entries.
import { gctx, entArea, entLength, isClosed, fmt } from "./geom";
import { sheetFrom } from "./sheet";

export const FIELD_NAMES = [["tarih", "Bugünün tarihi"], ["saat", "Saat"], ["ad", "Çizim adı"], ["title", "Antet: başlık"], ["number", "Antet: çizim numarası"], ["creator", "Antet: çizen"], ["alan", "Bir nesnenin alanı"], ["uzunluk", "Bir nesnenin uzunluğu"]];
export const fieldValue = (raw) => {
  const doc = gctx.stamp, [name, id] = raw.split(":"), num = (v) => fmt(v, gctx.prec).replace(".", gctx.dec);
  if (name === "tarih") return new Date().toLocaleDateString("tr-TR");
  if (name === "saat") return new Date().toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });
  if (!doc) return null;
  if (name === "ad") return doc.name;
  if (name === "alan" || name === "uzunluk") {
    const e = (doc.model || doc.entities).find((x) => x.id === id) || doc.entities.find((x) => x.id === id);
    return !e ? null : name === "uzunluk" ? num(entLength(e)) : isClosed(e) ? num(entArea(e)) : null;
  }
  return sheetFrom(doc)[name] || null;
};
