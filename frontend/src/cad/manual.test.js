import fs from "fs";
import path from "path";
import { MANUALS, manualFile, openManual } from "./manual";

test("every language of the manual has its PDF in the program", () => {
  for (const [k] of MANUALS) {
    const f = path.join(__dirname, "../../public", manualFile(k)), head = fs.readFileSync(f).subarray(0, 5).toString();
    expect(head).toBe("%PDF-");
  }
});
test("the desktop program opens it with the PDF reader, a browser in a new tab", async () => {
  const open = jest.spyOn(window, "open").mockReturnValue({});
  expect(await openManual("de")).toBe(true);
  expect(open.mock.calls[0][0]).toBe("/manual/cadrun-de.pdf");
  const seen = [];
  window.pywebview = { api: { open_manual: async (l) => { seen.push(l); return l === "tr" ? {} : { error: "yok" }; } } };
  expect(await openManual("tr")).toBe(true);
  expect(await openManual("en")).toBe(false);
  expect(seen).toEqual(["tr", "en"]);
  expect(open).toHaveBeenCalledTimes(1);
  delete window.pywebview; open.mockRestore();
});
