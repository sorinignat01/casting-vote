// Combines src/server.mjs and src/page.html into the single file casting-vote.mjs
import fs from "node:fs";
const read = f => fs.readFileSync(new URL(f, import.meta.url), "utf8");
const page = JSON.stringify(read("src/page.html")).replaceAll("\\n", "\\n\\\n");
fs.writeFileSync(new URL("casting-vote.mjs", import.meta.url), read("src/server.mjs").replace('"@@PAGE@@"', () => page));
