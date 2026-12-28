import * as ts from "../../ts.js";
import { getDeclarations } from "#node-utils";

export function resolveAliasedSymbol(
    symbol: ts.Symbol,
    checker: ts.Checker,
): ts.Symbol {
    const seen = new Set<ts.Symbol>();
    while (ts.SymbolFlags.Alias & symbol.flags) {
        symbol = checker.getAliasedSymbol(symbol);

        // #2438, with declaration files, we might have an aliased symbol which eventually points to itself.
        if (seen.has(symbol)) return symbol;
        seen.add(symbol);
    }
    return symbol;
}

/**
 * Get the exports of a module, starting with its own exports, followed by those of
 * each `export *` in the order they are written. TypeScript 6 used this order, while
 * TypeScript 7 orders exports by file. TypeDoc documents a symbol where it is first
 * converted and creates references elsewhere, so the order decides where it ends up.
 */
export function getExportsOfModule(
    symbol: ts.Symbol,
    checker: ts.Checker,
): readonly ts.Symbol[] {
    const result = checker.getExportsOfModule(symbol);
    if (!symbol.getExports().has(ts.InternalSymbolName.ExportStar)) {
        return result;
    }

    const names = new Set<ts.__String>();
    const seen = new Set<ts.Symbol>();
    const visit = (module: ts.Symbol) => {
        if (seen.has(module)) return;
        seen.add(module);

        const exports = module.getExports();
        for (const name of exports.keys()) {
            names.add(name);
        }

        const exportStar = exports.get(ts.InternalSymbolName.ExportStar);
        for (const declaration of exportStar ? getDeclarations(exportStar) : []) {
            if (!ts.isExportDeclaration(declaration) || !declaration.moduleSpecifier) continue;
            const target = checker.getSymbolAtLocation(declaration.moduleSpecifier);
            if (target) visit(target);
        }
    };
    visit(symbol);

    const order = new Map(Array.from(names, (name, index) => [name, index]));
    const position = (s: ts.Symbol) => order.get(s.escapedName) ?? order.size;
    return result.toSorted((a, b) => position(a) - position(b));
}
