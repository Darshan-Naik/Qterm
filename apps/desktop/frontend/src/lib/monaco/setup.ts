// Monaco runs from the bundle: workers are served locally and the React
// wrapper's loader is pointed at this copy. Left alone, the loader fetches an
// older Monaco from a CDN, so the editor breaks offline and mismatches the
// version the editor code is written against.
//
// Import-time side effect; the editor and diff views import it, and both are
// lazy, so none of Monaco loads until a file or diff is first opened.
import { loader } from "@monaco-editor/react";
import * as monaco from "monaco-editor";
import { json, typescript } from "monaco-editor";
import editorWorker from "monaco-editor/editor/editor.worker?worker";
import jsonWorker from "monaco-editor/language/json/json.worker?worker";
import cssWorker from "monaco-editor/language/css/css.worker?worker";
import htmlWorker from "monaco-editor/language/html/html.worker?worker";
import tsWorker from "monaco-editor/language/typescript/ts.worker?worker";

(self as unknown as { MonacoEnvironment: monaco.Environment }).MonacoEnvironment = {
  getWorker(_workerId: string, label: string) {
    if (label === "json") return new jsonWorker();
    if (label === "css" || label === "scss" || label === "less") return new cssWorker();
    if (label === "html" || label === "handlebars" || label === "razor") return new htmlWorker();
    if (label === "typescript" || label === "javascript") return new tsWorker();
    return new editorWorker();
  },
};

loader.config({ monaco });

// The TS worker only sees the open buffer (no tsconfig or node_modules), so
// semantic checks would flag every import. Syntax errors are still useful.
const diagnostics = { noSemanticValidation: true, noSyntaxValidation: false, noSuggestionDiagnostics: true };
typescript.typescriptDefaults.setDiagnosticsOptions(diagnostics);
typescript.javascriptDefaults.setDiagnosticsOptions(diagnostics);
json.jsonDefaults.setDiagnosticsOptions({ validate: true, allowComments: true, trailingCommas: "ignore" });
