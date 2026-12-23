import { mkdirSync } from "node:fs";
import { spawnSync } from "node:child_process";

const guide = spawnSync(process.execPath, [
  "scripts/ts-decl.ts",
  "src-editor/topos-edit/topos-edit.md",
  "docs/Topos Edit CLI Guide.md",
], { stdio: "inherit" });
if (guide.error) throw guide.error;
if (guide.status !== 0) process.exit(guide.status ?? 1);

mkdirSync("tmp", { recursive: true });
const result = spawnSync(process.execPath, [
  "../node_modules/@vscode/vsce/vsce",
  "package",
  "--no-dependencies",
  "--out",
  "../tmp/topos.vsix",
], { cwd: "vscode-topos", stdio: "inherit" });
if (result.error) throw result.error;
process.exit(result.status ?? 1);
