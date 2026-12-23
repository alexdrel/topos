import { chmod, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";

const RUNTIME_TOKEN = "{{TOPOS_RUNTIME}}";
const OUT_TOKEN = "{{TOPOS_OUT}}";

interface CliLauncherOptions {
  storagePath: string;
  extensionPath: string;
  runtimePath: string;
  platform?: typeof process.platform;
}

export interface CliLauncher {
  binPath: string;
}

export async function ensureCliLauncher(options: CliLauncherOptions): Promise<CliLauncher> {
  const platform = options.platform ?? process.platform;
  const windows = isWindows(platform);
  const binPath = cliBinPath(options.storagePath);
  const templateDir = join(options.extensionPath, "bin");
  const outDir = join(options.extensionPath, "out");
  await mkdir(binPath, { recursive: true });
  for (const entry of await readdir(templateDir, { withFileTypes: true })) {
    if (!entry.isFile() || (windows ? !entry.name.endsWith(".cmd") : entry.name.includes("."))) continue;
    const template = await readFile(join(templateDir, entry.name), "utf8");
    const launcherPath = join(binPath, entry.name);
    await writeFile(launcherPath, renderLauncher(template, options.runtimePath, outDir, windows), "utf8");
    if (!windows) await chmod(launcherPath, 0o755);
  }
  return { binPath };
}

export function cliBinPath(storagePath: string): string {
  return join(storagePath, "bin");
}

function isWindows(platform: typeof process.platform): boolean {
  return platform === "win32";
}

function renderLauncher(template: string, runtimePath: string, outDir: string, isWindows: boolean): string {
  if (!template.includes(RUNTIME_TOKEN) || !template.includes(OUT_TOKEN)) {
    throw new Error("Topos CLI launcher template is missing required values");
  }
  const escape = isWindows ? escapeBatchValue : escapeShellValue;
  const rendered = template.replaceAll(RUNTIME_TOKEN, () => escape(runtimePath)).replaceAll(OUT_TOKEN, () => escape(outDir));
  return rendered;
}

function escapeShellValue(value: string): string {
  return value.replaceAll("'", `'"'"'`);
}

function escapeBatchValue(value: string): string {
  return value.replaceAll("%", "%%").replaceAll('"', '""');
}
