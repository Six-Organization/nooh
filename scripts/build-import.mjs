// Bundle scripts/import-produk.ts jadi satu file ESM yang bisa dijalankan Node.
// Dipakai oleh npm script "import:produk". Bundling (bukan tsx) dipakai supaya
// resolusi package & import.meta.url benar.
import { build } from "esbuild";

await build({
  entryPoints: ["scripts/import-produk.ts"],
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  external: ["pg-native"], // binding native opsional pg — tak dipakai
  outfile: "node_modules/.cache/import-produk.mjs",
  banner: {
    js: "import{createRequire as __cr}from'module';const require=__cr(import.meta.url);",
  },
  logLevel: "error",
});
