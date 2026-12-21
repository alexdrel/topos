import * as vscode from "vscode";
import { renderToposDocument } from "./render.ts";
import { type ActiveToposSource, findToposDocument, isToposTabInput, showNoSource } from "./source.ts";
import { sameUri, uriFilename } from "./util.ts";
import { ViewerWebview } from "./viewer-webview.ts";

const snapshotTexts = new Map<vscode.WebviewPanel, string>();

interface ExtractedSource {
  uri: vscode.Uri;
  offset: number;
  original: string;
  fenced: boolean;
}

const extractedSources = new WeakMap<vscode.TextDocument, ExtractedSource>();

export function hasExtractedSource(document: vscode.TextDocument): boolean {
  return extractedSources.has(document);
}

export function activeSnapshotText(): string | undefined {
  for (const [panel, text] of snapshotTexts) {
    if (panel.active) return text;
  }
  return undefined;
}

export async function editSource(source: ActiveToposSource | undefined): Promise<void> {
  if (!source) return showNoSource();

  if (source.kind === "document") {
    await openDocumentWith(source, "topos.editor");
    return;
  }

  const { document, range } = source;
  const anchor = source.kind === "fence"
    ? new vscode.Range(document.lineAt(range.start.line - 1).range.start, document.lineAt(range.end.line + 1).range.end)
    : range;
  const original = document.getText(anchor);
  await openTextInSlate(source.text, {
    uri: document.uri,
    offset: document.offsetAt(anchor.start),
    original,
    fenced: source.kind === "fence" || original !== source.text,
  });
}

export async function openTextInSlate(text: string, origin?: ExtractedSource): Promise<void> {
  const document = await vscode.workspace.openTextDocument({
    language: "topos",
    content: text,
  });
  if (origin) extractedSources.set(document, origin);
  await vscode.commands.executeCommand(
    "vscode.openWith",
    document.uri,
    "topos.editor",
    vscode.ViewColumn.Beside,
  );
}

export async function applyToSource(): Promise<void> {
  const input = vscode.window.tabGroups.activeTabGroup.activeTab?.input;
  if (!(input instanceof vscode.TabInputCustom) || input.viewType !== "topos.editor") return;
  const diagram = findToposDocument(input.uri);
  const origin = diagram && extractedSources.get(diagram);
  if (!diagram || !origin) return;

  const document = await vscode.workspace.openTextDocument(origin.uri);
  const text = document.getText();
  let offset = origin.offset;
  if (!text.startsWith(origin.original, offset)) {
    offset = text.indexOf(origin.original);
    if (offset < 0 || offset !== text.lastIndexOf(origin.original)) {
      void vscode.window.showWarningMessage("Topos couldn't find a unique match for the original diagram in its source.");
      return;
    }
  }

  const { original, fenced } = origin;
  const bodyStart = fenced ? original.indexOf("\n") + 1 : 0;
  const bodyEnd = fenced ? original.lastIndexOf("\n") + 1 : original.length;
  const start = offset + bodyStart;
  const end = offset + bodyEnd;
  const range = new vscode.Range(document.positionAt(start), document.positionAt(end));
  const eol = document.eol === vscode.EndOfLine.CRLF ? "\r\n" : "\n";
  const diagramText = diagram.getText().replace(/\r?\n/g, eol);
  const replacement = fenced && !diagramText.endsWith(eol) ? diagramText + eol : diagramText;
  const edit = new vscode.WorkspaceEdit();
  edit.replace(document.uri, range, replacement);
  if (!await vscode.workspace.applyEdit(edit)) {
    void vscode.window.showWarningMessage("Topos couldn't update the source document.");
    return;
  }

  origin.offset = offset;
  origin.original = original.slice(0, bodyStart) + replacement + original.slice(bodyEnd);
}

export function viewSource(context: vscode.ExtensionContext, source: ActiveToposSource | undefined): void {
  if (!source) return showNoSource();

  const filename = uriFilename(source.document.uri, "diagram");
  const { text, fence, override } = source;
  const panel = vscode.window.createWebviewPanel(
    "topos.view",
    `View: ${filename}`,
    vscode.ViewColumn.Active,
    { enableScripts: true },
  );
  panel.iconPath = vscode.Uri.joinPath(
    context.extensionUri,
    "resources",
    "topos-view.svg",
  );
  const viewer = new ViewerWebview(
    panel,
    (appearance) => renderToposDocument(text, fence, override, appearance),
  );
  snapshotTexts.set(panel, text);
  panel.onDidDispose(() => {
    snapshotTexts.delete(panel);
    viewer.dispose();
  });
}

async function openDocumentWith(source: ActiveToposSource, viewType: string): Promise<void> {
  const input = vscode.window.tabGroups.activeTabGroup.activeTab?.input;
  if (isToposTabInput(input) && sameUri(input.uri, source.document.uri)) {
    await vscode.commands.executeCommand("reopenActiveEditorWith", viewType);
  } else {
    await vscode.commands.executeCommand("vscode.openWith", source.document.uri, viewType);
  }
}
