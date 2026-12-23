import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { build, type BuildOptions, type Plugin, watch } from "rolldown";

const rawAssets: Plugin = {
  name: "raw-assets",
  async load(id) {
    if (!id.endsWith("?raw")) return;
    const path = id.slice(0, -4);
    this.addWatchFile(path);
    return { code: await readFile(path, "utf8"), moduleType: "text" };
  },
};

const sharedCore: Plugin = {
  name: "shared-topos-core",
  resolveId(source, importer) {
    if (!importer || !source.startsWith(".")) return;
    const path = resolve(dirname(importer), source);
    if (sharedCoreModules.has(path)) {
      return { id: "#topos-core", external: true };
    }
  },
};
const sharedCoreModules = new Set([
  "src/topos.ts",
  "src/enamel/svg.ts",
  "src/trace/trace-map.ts",
].map((file) => resolve(file)));

const runtime = { platform: "node", transform: { target: "node20" } } as const;
const comments = { legal: true, jsdoc: false };
const bundles: BuildOptions[] = [];
const packageOnly = process.argv.includes("--package");
for (const dir of packageOnly ? ["package-topos/dist"] : ["package-topos/dist", "vscode-topos/out"]) {
  bundles.push(
    {
      ...runtime,
      input: "package-topos/topos-core.ts",
      output: { file: `${dir}/topos-core.js`, comments },
    },
    { ...runtime, input: "package-topos/cli.ts", external: ["#topos-core"], output: { file: `${dir}/topos.js`, comments } },
  );
}
if (!packageOnly) {
  bundles.push(
    {
      ...runtime,
      input: "src-editor/topos-edit/topos-edit.ts",
      external: ["#topos-core"],
      plugins: [sharedCore],
      output: { file: "vscode-topos/out/topos-edit.js", comments },
    },
    {
      ...runtime,
      input: "vscode-topos/src/extension.ts",
      external: ["vscode", "#topos-core"],
      plugins: [rawAssets],
      output: { file: "vscode-topos/out/extension.js", comments },
    },
    { platform: "browser", input: "vscode-topos/src/webview/main.ts", plugins: [rawAssets], output: { file: "vscode-topos/out/webview.js", comments } },
  );
}

if (process.argv.includes("--watch")) {
  watch(bundles).on("event", (event) => {
    if (event.code === "ERROR") console.error(event.error);
  });
} else {
  await build(bundles);
}
