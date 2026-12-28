import { deepStrictEqual as equal, ok } from "assert";
import { fileURLToPath } from "url";
import * as ts from "../../lib/ts.js";
import { getChecker } from "../../lib/utils/checker.js";
import { createProgram } from "../../lib/utils/compiler.js";

const file = fileURLToPath(new URL("../converter2/behavior/unionOrder.ts", import.meta.url));

describe("getChecker", () => {
    let program: ts.Program;
    let checker: ts.Checker;
    let nodes: ts.TypeNode[];
    let asked: unknown[];

    beforeEach(() => {
        program = createProgram({ rootNames: [file], options: {} });
        const statement = program.getSourceFile(file)?.statements.find(ts.isInterfaceDeclaration);
        ok(statement);
        nodes = statement.members.filter(ts.isPropertySignatureDeclaration).flatMap(member => member.type ?? []);

        asked = [];
        const original = program.getProject().checker;
        const getTypeAtLocation = original.getTypeAtLocation;
        Object.defineProperty(original, "getTypeAtLocation", {
            value: Object.assign((arg: ts.Node & ts.Node[]) => {
                asked.push(arg);
                return getTypeAtLocation(arg);
            }, { gen: getTypeAtLocation.gen }),
        });
        checker = getChecker(program);
    });

    afterEach(() => program.dispose());

    it("Returns one checker for each program", () => {
        equal(getChecker(program) === checker, true);
        const other = createProgram({ rootNames: [file], options: {} });
        equal(getChecker(other) === checker, false);
        other.dispose();
    });

    it("Asks the compiler each question once", () => {
        const type = checker.getTypeAtLocation(nodes[0]);
        equal(checker.getTypeAtLocation(nodes[0]) === type, true);
        equal(asked, [nodes[0]]);
    });

    it("Only asks about the nodes in an array which are not known yet", () => {
        const [a, b, c] = nodes;
        const typeB = checker.getTypeAtLocation(b);
        const types = checker.getTypeAtLocation([a, b, c]);
        equal(types[1] === typeB, true);
        equal(types.map(type => type.id), [a, b, c].map(node => checker.getTypeAtLocation(node).id));
        equal(asked.length, 2);
        equal(asked[1] instanceof Array && asked[1].length === 2 && asked[1][0] === a && asked[1][1] === c, true);
    });

    it("Tells questions apart by every argument", () => {
        const type = checker.getTypeAtLocation(nodes[3]);
        equal(checker.getPropertyOfType(type, "length")?.name, "length");
        equal(checker.getPropertyOfType(type, "concat")?.name, "concat");
        equal(checker.getPropertyOfType(type, "missing"), undefined);
    });
});
