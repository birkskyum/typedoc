import { deepStrictEqual as equal, throws } from "assert";
import { join } from "path";
import { Application, Converter, EntryPointStrategy } from "../lib/index.js";
import type * as ts from "../lib/ts.js";
import { normalizePath } from "../lib/utils/index.js";
import { expandPackages } from "../lib/utils/package-manifest.js";

import { type ProjectAPI, tempdirProject } from "./fs-fixture-builder.js";
import { TestLogger } from "./TestLogger.js";
import { createGlobString, MinimatchSet } from "../lib/utils/paths.js";

describe("Packages support", () => {
    using project = tempdirProject();

    afterEach(() => {
        project.rm();
    });

    it("handles monorepos", () => {
        project.addJsonFile("tsconfig.json", {
            compilerOptions: {
                strict: true,
                sourceMap: true,
            },
            exclude: ["node_modules", "dist"],
        });
        const childTsconfig = {
            extends: "../../tsconfig.json",
            compilerOptions: {
                outDir: "dist",
            },
        };
        project.addJsonFile("package.json", {
            name: "typedoc-multi-package-example",
            main: "dist/index.js",
            workspaces: ["packages/*"],
        });

        // Bar, types entry point
        project.addFile(
            "packages/bar/index.d.ts",
            "export function bar(): void;",
        );
        project.addJsonFile("packages/bar/package.json", {
            name: "typedoc-multi-package-bar",
            version: "1.0.0",
            types: "index.d.ts",
        });
        project.addJsonFile("packages/bar/tsconfig.json", childTsconfig);

        // Baz, TypeScript "main" entry point
        project.addFile("packages/baz/index.ts", "export function baz(): {}");
        project.addJsonFile("packages/baz/package.json", {
            name: "typedoc-multi-package-baz",
            version: "1.0.0",
            main: "index.ts",
        });
        project.addJsonFile("packages/baz/tsconfig.json", childTsconfig);

        // Bay, entry point with "typedoc.entryPoint"
        project.addFile("packages/bay/dist/index.js", "module.exports = 123");
        project.addFile("packages/bay/index.ts", "export function foo() {}");
        project.addJsonFile("packages/bay/package.json", {
            name: "typedoc-multi-package-bay",
            version: "1.0.0",
            main: "dist/index",
            typedoc: {
                entryPoint: "index.ts",
            },
        });
        project.addJsonFile("packages/bay/tsconfig.json", childTsconfig);

        // Ign, ignored package
        project.addFile("packages/ign/dist/index.js", "module.exports = 123");
        project.addFile("packages/ign/index.ts", "export function ign() {}");
        project.addJsonFile("packages/ign/package.json", {
            name: "typedoc-multi-package-ign",
            version: "1.0.0",
            main: "dist/index",
        });
        project.addJsonFile("packages/ign/tsconfig.json", childTsconfig);

        project.write();
        const logger = new TestLogger();
        const packages = expandPackages(
            logger,
            normalizePath(project.cwd),
            [createGlobString(normalizePath(project.cwd), ".")],
            new MinimatchSet([createGlobString(normalizePath(project.cwd), "**/ign")]),
        );

        equal(
            packages,
            [
                join(project.cwd, "packages/bar"),
                join(project.cwd, "packages/bay"),
                join(project.cwd, "packages/baz"),
            ].map(normalizePath),
        );

        logger.expectNoOtherMessages();
    });

    it("handles single packages", () => {
        project.addJsonFile("tsconfig.json", {
            compilerOptions: {
                outDir: "dist",
                sourceMap: true,
                strict: true,
            },
            include: ["src"],
        });
        project.addJsonFile("package.json", {
            name: "typedoc-single-package",
            main: "dist/index.js",
        });
        // Split up this string so that VSCode doesn't try to use it for this file.
        project.addFile("dist/index.js", `//` + `# sourceMappingURL=index.js.map`);
        project.addJsonFile("dist/index.js.map", {
            version: 3,
            file: "index.js",
            sourceRoot: "",
            sources: ["../src/index.ts"],
            names: [],
            mappings: "",
        });
        project.addFile(
            "src/index.ts",
            `export function helloWorld() { return "Hello World!"; }`,
        );
        project.write();

        const logger = new TestLogger();
        const packages = expandPackages(
            logger,
            normalizePath(project.cwd),
            [createGlobString(normalizePath(project.cwd), ".")],
            new MinimatchSet([]),
        );

        logger.expectNoOtherMessages();
        equal(packages, [normalizePath(project.cwd)]);
    });

    it("Handles TS 4.7 extensions", () => {
        project.addJsonFile("tsconfig.json", {
            compilerOptions: {
                outDir: "dist",
                sourceMap: true,
                strict: true,
            },
            include: ["src"],
        });
        project.addJsonFile("package.json", {
            name: "typedoc-single-package",
            main: "dist/index.cjs",
        });
        // Split up this string so that VSCode doesn't try to use it for this file.
        project.addFile("dist/index.cjs", `//` + `# sourceMappingURL=index.cjs.map`);
        project.addJsonFile("dist/index.cjs.map", {
            version: 3,
            file: "index.cjs",
            sourceRoot: "",
            sources: ["../src/index.cts"],
            names: [],
            mappings: "",
        });
        project.addFile(
            "src/index.cts",
            `export function helloWorld() { return "Hello World!"; }`,
        );
        project.write();

        const logger = new TestLogger();
        const packages = expandPackages(
            logger,
            normalizePath(project.cwd),
            [createGlobString(normalizePath(project.cwd), ".")],
            new MinimatchSet([]),
        );

        logger.expectNoOtherMessages();
        equal(packages, [normalizePath(project.cwd)]);
    });

    describe("Program disposal", () => {
        function addPackages(project: ProjectAPI, names: string[]) {
            for (const name of names) {
                project.addFile(`packages/${name}/index.ts`, `export function ${name}() {}`);
                project.addJsonFile(`packages/${name}/package.json`, {
                    name,
                    version: "1.0.0",
                    main: "index.ts",
                });
                project.addJsonFile(`packages/${name}/tsconfig.json`, {
                    compilerOptions: { strict: true },
                });
            }
        }

        async function getApp(project: ProjectAPI, names: string[]) {
            const app = await Application.bootstrap({
                entryPointStrategy: EntryPointStrategy.Packages,
                entryPoints: names.map((name) => normalizePath(join(project.cwd, "packages", name))),
                name: "test",
                readme: "none",
            });
            app.logger = new TestLogger();

            const programs: ts.Program[] = [];
            app.converter.on(Converter.EVENT_BEGIN, (context) => {
                programs.push(...context.programs);
            });
            return { app, programs };
        }

        function expectDisposed(programs: ts.Program[], count: number) {
            equal(programs.length, count);
            for (const program of programs) {
                throws(() => program.getSemanticDiagnostics(), /snapshot \d+ not found|disposed/);
            }
        }

        it("Disposes each package's programs after converting it", async () => {
            using project = tempdirProject("dispose");
            addPackages(project, ["a", "b"]);
            project.write();

            const { app, programs } = await getApp(project, ["a", "b"]);
            const converted = await app.convert();
            equal(converted?.children?.map((c) => c.name), ["a", "b"]);
            expectDisposed(programs, 2);
        });

        it("Keeps programs from another application alive inside a converter event", async () => {
            using project = tempdirProject("dispose-plugin");
            addPackages(project, ["a", "b"]);
            project.write();

            const { app, programs } = await getApp(project, ["a"]);
            const other = await Application.bootstrap({
                entryPoints: [normalizePath(join(project.cwd, "packages/b/index.ts"))],
                tsconfig: normalizePath(join(project.cwd, "packages/b/tsconfig.json")),
            });
            let external: ts.Program | undefined;
            app.converter.on(Converter.EVENT_BEGIN, () => {
                external = other.getEntryPoints()?.[0].program;
            });

            try {
                await app.convert();
                expectDisposed(programs, 1);
                equal(external?.getSemanticDiagnostics(), []);
            } finally {
                external?.dispose();
            }
        });

        it("Does not dispose programs owned by an overlapping conversion", async () => {
            using project = tempdirProject("dispose-overlap");
            addPackages(project, ["a", "b", "c", "d"]);
            project.write();

            const first = await getApp(project, ["a", "b"]);
            const second = await getApp(project, ["c", "d"]);
            const converted = await Promise.all([first.app.convert(), second.app.convert()]);

            equal(
                converted.map((p) => p?.children?.map((c) => c.name)),
                [["a", "b"], ["c", "d"]],
            );
            expectDisposed(first.programs, 2);
            expectDisposed(second.programs, 2);
        });
    });
});
