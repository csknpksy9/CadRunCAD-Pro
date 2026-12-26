// The user manual: one PDF per language in public/manual, part of the program so that it opens without internet.
// Its source is a document outside the repository; the PDFs are made again from it when the text changes.
import { log } from "./store";

export const MANUALS = [["tr", "Türkçe", "Kullanım kılavuzu"], ["en", "English", "User manual"], ["de", "Deutsch", "Benutzerhandbuch"], ["es", "Español", "Manual de usuario"]];
export const manualFile = (lang) => `manual/cadrun-${lang}.pdf`;

// The desktop program hands the file to the PDF reader of the computer, a browser shows it in a new tab. Returns true when it was opened.
export async function openManual(lang) {
  const desktop = window.pywebview?.api;
  if (desktop) {
    const error = await desktop.open_manual(lang).then((r) => r?.error, (e) => String(e?.message || e));
    if (error) log(`Kılavuz açılamadı: ${error}`, "err");
    return !error;
  }
  const w = window.open(`${process.env.PUBLIC_URL || ""}/${manualFile(lang)}`, "_blank");
  if (!w) { log("Tarayıcı yeni sekmeyi engelledi. Bu sayfa için açılır pencerelere izin verin", "err"); return false; }
  w.opener = null;
  return true;
}
