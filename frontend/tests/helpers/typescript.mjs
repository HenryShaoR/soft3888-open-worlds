import { registerHooks } from "node:module";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import ts from "typescript";

// Resolve extensionless app imports and compile JSX with the existing dependency.
export function registerTypeScript(transform = source => source) {
  return registerHooks({
    resolve(specifier, context, next) {
      if (specifier.startsWith(".") && context.parentURL) {
        const url = new URL(specifier, context.parentURL);
        for (const extension of [".tsx", ".ts"]) {
          if (existsSync(fileURLToPath(url) + extension)) return next(url.href + extension, context);
        }
      }
      return next(specifier, context);
    },
    load(url, context, next) {
      if (!/\.(tsx|ts)$/.test(url)) return next(url, context);
      return {
        format: "module", shortCircuit: true,
        source: ts.transpileModule(transform(readFileSync(fileURLToPath(url), "utf8"), url), {
          compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext },
        }).outputText,
      };
    },
  });
}
