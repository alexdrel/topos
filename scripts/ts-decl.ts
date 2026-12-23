import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, matchesGlob, resolve } from "node:path";
import { isIdentifier, isVariableStatement, SyntaxKind } from "typescript/ast";
import { API, formatDiagnostics } from "typescript/sync";

const [input, output, tsconfig = "tsconfig.json"] = process.argv.slice(2);
if (!input || !output) throw new Error("Usage: node scripts/ts-decl.ts <input.md> <output.md> [tsconfig.json]");
const template = readFileSync(input, "utf8");
const config = resolve(tsconfig);
using api = new API();
const project = api.createSnapshot({ openProjects: [config] }).getConfiguredProject(config);
if (!project) throw new Error(`Cannot load ${config}`);

const reference = template.replace(/^```ts-decl (.+?\.ts)[ \t]*\r?\n([\s\S]*?)^```[ \t]*$/gm, (_, file: string, body: string) => {
  const { diagnostics, outputFiles } = project.program.getDeclarationEmit([resolve(file)]);
  if (diagnostics.length) throw new Error(formatDiagnostics(diagnostics, api));
  const [declaration] = outputFiles.values();
  if (!declaration) throw new Error(`No declaration emitted for ${file}`);
  const patterns = body.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const include = patterns.filter((p) => !p.startsWith("!"));
  const exclude = patterns.filter((p) => p.startsWith("!")).map((p) => p.slice(1));
  const selected: string[] = [];
  using parsed = api.createSourceFile(file.replace(/\.ts$/, ".d.ts"), declaration.text);
  for (const statement of parsed.sourceFile.statements) {
    const node = isVariableStatement(statement) ? statement.declarationList.declarations[0] : statement;
    if (!("name" in node) || !node.name || !isIdentifier(node.name)) continue;
    const name = node.name.text;
    if (include.length && !include.some((pattern) => matchesGlob(name, pattern))) continue;
    if (exclude.some((pattern) => matchesGlob(name, pattern))) continue;
    let snippet = declaration.text.slice(statement.pos, statement.end);
    if ("modifiers" in statement && Array.isArray(statement.modifiers)) {
      for (const modifier of [...statement.modifiers].reverse()) {
        if (modifier.kind !== SyntaxKind.ExportKeyword && modifier.kind !== SyntaxKind.DeclareKeyword) continue;
        const end = modifier.end - statement.pos;
        const start = end - (modifier.kind === SyntaxKind.ExportKeyword ? "export".length : "declare".length);
        snippet = snippet.slice(0, start) + snippet.slice(end).replace(/^[ \t]+/, "");
      }
    }
    selected.push(snippet.trim());
  }
  if (!selected.length) throw new Error(`No declarations selected from ${file}`);
  return ["```ts", ...selected, "```"].join("\n");
});
mkdirSync(dirname(output), { recursive: true });
writeFileSync(output, reference);
