import { readFileSync } from "fs";
import { version } from "../package.json";

test("the version of the program is the newest one in SURUMLER.md", () => {
  const [newest] = readFileSync("../SURUMLER.md", "utf8").match(/^\| \d+\.\d+ (?=\|)/m);
  expect(newest.slice(2).trim()).toBe(version.split(".").slice(0, 2).join("."));
});
