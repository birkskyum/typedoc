import type * as ts from "../ts.js";

/**
 * Methods whose answer depends only on the program and the arguments, and which
 * TypeDoc calls repeatedly with the same arguments.
 */
const CACHED_METHODS = [
    "getAliasedSymbol",
    "getBaseConstraintOfType",
    "getDeclaredTypeOfSymbol",
    "getExportsOfModule",
    "getMergedSymbol",
    "getPropertyOfType",
    "getRootSymbols",
    "getSignatureFromDeclaration",
    "getSymbolAtLocation",
    "getSymbolOfDeclaration",
    "getSymbolOfNode",
    "getTypeArguments",
    "getTypeAtLocation",
    "getTypeOfSymbol",
    "getTypeOfSymbolAtLocation",
    "getTypePredicateOfSignature",
    "isArrayType",
    "typeToTypeNode",
] as const satisfies readonly (keyof ts.Checker)[];

const checkers = new WeakMap<ts.Program, ts.Checker>();

/**
 * Get the checker of a program. Each question to the checker is a request to the
 * compiler process, so answers are remembered until the program is released.
 */
export function getChecker(program: ts.Program): ts.Checker {
    let checker = checkers.get(program);
    if (!checker) {
        checker = createCachedChecker(program.getProject().checker);
        checkers.set(program, checker);
    }
    return checker;
}

function createCachedChecker(checker: ts.Checker): ts.Checker {
    const cached: ts.Checker = Object.create(checker);
    for (const name of CACHED_METHODS) {
        const method = checker[name];
        Object.defineProperty(cached, name, {
            value: Object.assign(cacheAnswers(method), { gen: method.gen }),
        });
    }
    return cached;
}

function cacheAnswers(method: (...args: any[]) => any) {
    const answers: Answer = { known: false };

    return (...args: unknown[]) => {
        const [first] = args;
        // Some methods take several symbols or nodes, and answer for each of them.
        if (Array.isArray(first)) {
            const items = first.map(item => findAnswer(answers, [item]));
            const missing = items.filter(item => !item.known);
            if (missing.length) {
                const found: unknown[] = method(first.filter((_, i) => !items[i].known));
                missing.forEach((item, i) => setAnswer(item, found[i]));
            }
            return items.map(item => item.value);
        }
        const answer = findAnswer(answers, args);
        if (!answer.known) setAnswer(answer, method(...args));
        return answer.value;
    };
}

interface Answer {
    known: boolean;
    value?: unknown;
    byNextArg?: Map<unknown, Answer>;
}

/** Arguments are compared by identity, as the API returns the same object for the same symbol, type or node. */
function findAnswer(answer: Answer, args: readonly unknown[]): Answer {
    for (const arg of args) {
        answer.byNextArg ??= new Map();
        let next = answer.byNextArg.get(arg);
        if (!next) answer.byNextArg.set(arg, next = { known: false });
        answer = next;
    }
    return answer;
}

function setAnswer(answer: Answer, value: unknown) {
    answer.known = true;
    answer.value = value;
}
