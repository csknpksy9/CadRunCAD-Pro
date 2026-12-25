import axios from "axios";
import { download, exportSolid } from "./io";
import { getState, newDoc, setState } from "./store";

jest.mock("axios", () => ({ __esModule: true, default: { post: jest.fn(), get: jest.fn(), interceptors: { request: { use() {} }, response: { use() {} } } } }));

const said = () => getState().log.map((l) => l.t).join("\n");
const blobOf = (text) => new Blob([text]);

Blob.prototype.text ||= function () { return new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsText(this); }); }; // not in jsdom

beforeEach(() => {
  setState({ doc: { ...newDoc(), name: "Şase", features: [{ id: "b", type: "box", name: "Kutu", params: { l: 1, w: 1, h: 1 } }] }, bodies: [], log: [] });
});

test("an empty file is not saved, and the user is told", async () => {
  expect(await download(blobOf(""), "a.step")).toBe(false);
  expect(said()).toMatch(/a\.step kaydedilmedi/);
});

test.each([["Internal Server Error", /Internal Server Error/], ['{"detail":"Disk dolu"}', /Dışa aktarma hatası: Disk dolu/], ["", /status 500/]])("a refused export says why: %s", async (body, msg) => {
  axios.post.mockRejectedValueOnce(Object.assign(new Error("Request failed with status 500"), { response: { data: blobOf(body) } }));
  await exportSolid("step");
  expect(said()).toMatch(msg);
});
