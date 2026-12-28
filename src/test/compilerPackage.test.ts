import { deepStrictEqual as equal, ok } from "assert";
import { join } from "path";
import { Application, ReferenceType } from "../lib/index.js";
import { normalizePath } from "../lib/utils/index.js";
import { tempdirProject } from "./fs-fixture-builder.js";
import { TestLogger } from "./TestLogger.js";

// Each compiler has its own layout for the package with its lib files, which must not show in the documentation.
describe("Compiler packages", () => {
    for (
        const libFile of [
            "node_modules/@typescript/typescript-linux-x64/lib/lib.es5.d.ts",
            "node_modules/@tsrs/linux-x64-gnu/lib.es5.d.ts",
        ]
    ) {
        it(`Links to types in ${libFile} as part of typescript`, async () => {
            using project = tempdirProject("compiler-package");
            project.addFile(libFile, "type NoInfer<T> = intrinsic;");
            project.addFile("index.ts", "export function pick<T>(value: NoInfer<T>): void {}");
            project.addJsonFile("package.json", { name: "compiler-package" });
            project.addJsonFile("tsconfig.json", {
                compilerOptions: { noLib: true, types: [] },
                files: [libFile, "index.ts"],
            });
            project.write();

            const app = await Application.bootstrap({
                entryPoints: [normalizePath(join(project.cwd, "index.ts"))],
                tsconfig: normalizePath(join(project.cwd, "tsconfig.json")),
                skipErrorChecking: true,
            });
            app.logger = new TestLogger();
            const converted = await app.convert();
            const type = converted?.children?.[0].signatures?.[0].parameters?.[0].type;
            ok(type instanceof ReferenceType);

            equal(type.toString(), "NoInfer<T>");
            equal(type.package, "typescript");
            equal(type.toObject(app.serializer).target, {
                packageName: "typescript",
                packagePath: "lib/lib.es5.d.ts",
                qualifiedName: "NoInfer",
            });
        });
    }
});
