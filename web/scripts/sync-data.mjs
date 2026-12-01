// Copies the real deployment addresses and recorded on-chain runs from ../deployments into src/data.
import { readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const src = resolve(here, "..", "..", "deployments");
const out = resolve(here, "..", "src", "data");
if (!existsSync(src)) {
  console.log("sync-data: ../deployments not found, keeping committed src/data");
  process.exit(0);
}
const read = (f) => JSON.parse(readFileSync(resolve(src, f), "utf8"));

writeFileSync(
  resolve(out, "deployments.json"),
  JSON.stringify({ base: read("84532.json"), unichain: read("1301.json"), lasna: read("lasna.json") }, null, 2),
);

const list = (dir, version) =>
  existsSync(resolve(src, dir))
    ? readdirSync(resolve(src, dir))
        .filter((f) => f.endsWith(".json"))
        .sort()
        .map((f) => ({ file: f, version, ...read(`${dir}/${f}`) }))
    : [];
const runs = [...list("v1/runs", 1), ...list("runs", 2)];
const slim = (k, v) => (k === "receipt" ? undefined : v);
writeFileSync(resolve(out, "evidence.json"), JSON.stringify({ report: read("report.json"), runs }, slim, 2));
console.log(`sync-data: ${runs.length} runs`);
