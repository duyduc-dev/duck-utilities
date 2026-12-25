// Packs dist-store/ into the zip for the Chrome Web Store. Run after a store build ("pnpm zip" does both).
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const manifest = JSON.parse(readFileSync("dist-store/manifest.json", "utf8"));
const zip = resolve(`duckai-extension-${manifest.version}.zip`);

const staging = mkdtempSync(join(tmpdir(), "duckai-zip-"));
cpSync("dist-store", staging, { recursive: true });
// The store refuses "key" and gives the item its own ID; "key" only fixes the ID of an unpacked build.
delete manifest.key;
writeFileSync(join(staging, "manifest.json"), JSON.stringify(manifest, null, 2));

rmSync(zip, { force: true }); // zip would add to an old one
// .vite/ is the build's own bookkeeping
execFileSync("zip", ["-rqX", zip, ".", "-x", ".vite/*", "*.DS_Store"], { cwd: staging, stdio: "inherit" });
rmSync(staging, { recursive: true });
console.log(zip);
