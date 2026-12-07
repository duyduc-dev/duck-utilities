#!/usr/bin/env node
/**
 * Reports which components/hooks React Compiler skips (and why).
 * Same data the react-compiler-marker IDE extension shows, as a CLI.
 *
 * Usage (from the project folder, which may be a subfolder of the repository):
 *   node .claude/skills/refactor/scripts/compiler-report.cjs            # every tracked src/**.ts(x)
 *   node .claude/skills/refactor/scripts/compiler-report.cjs a.tsx b.ts # only these files
 *
 * Exit code 1 when anything failed to compile.
 */
const { execSync } = require("child_process");
const fs = require("fs");
const path = require("path");

// the folder that holds .claude/, not the git root: this project sits inside a larger repository
const root = path.resolve(__dirname, "../../../..");
const req = (id) => require(require.resolve(id, { paths: [root] }));
const babel = req("@babel/core");
const compiler = req("babel-plugin-react-compiler");
const presetTs = require.resolve("@babel/preset-typescript", { paths: [root, path.dirname(require.resolve("@babel/core", { paths: [root] }))] });

const SRC = process.env.SRC_DIR || "src";
const sh = (cmd) => execSync(cmd, { cwd: root, encoding: "utf8" }).split("\n").filter(Boolean);
const args = process.argv.slice(2);
const files = (args.length
  ? args
  : [...sh(`git ls-files '${SRC}/*.ts' '${SRC}/*.tsx'`), ...sh(`git ls-files --others --exclude-standard ${SRC}`)]
).filter((f) => /\.tsx?$/.test(f) && fs.existsSync(path.resolve(root, f)));

let ok = 0;
const failed = [];
for (const file of files) {
  const abs = path.resolve(root, file);
  const events = [];
  try {
    babel.transformSync(fs.readFileSync(abs, "utf8"), {
      filename: abs,
      babelrc: false,
      configFile: false,
      presets: [[presetTs, { isTSX: true, allExtensions: true }]],
      plugins: [[compiler, { panicThreshold: "none", logger: { logEvent: (_f, e) => events.push(e) } }]],
    });
  } catch (e) {
    failed.push(`${file} | PARSE | ${e.message.split("\n")[0]}`);
    continue;
  }
  for (const e of events) {
    if (e.kind === "CompileSuccess") ok++;
    else if (e.kind === "CompileError" || e.kind === "CompileDiagnostic") {
      const d = e.detail || {};
      const reason = String(d.reason || d.options?.reason || JSON.stringify(d)).slice(0, 200);
      failed.push(`${file}:${e.fnLoc?.start?.line ?? "?"} | ${d.category || d.options?.category || ""} | ${reason}`);
    }
  }
}
console.log(`compiled OK: ${ok}   not compiled: ${failed.length}`);
failed.forEach((l) => console.log("  " + l));
process.exit(failed.length ? 1 : 0);
