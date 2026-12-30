import cffnpwrConfig from "@cffnpwr/eslint-config";
import tsEslintParser from "@typescript-eslint/parser";
import { defineConfig, globalIgnores } from "eslint/config";
import globals from "globals";

const files = ["**/*.ts"];

export default defineConfig([
  globalIgnores([".cloudflare/"]),
  {
    files,
    languageOptions: {
      parser: tsEslintParser,
      parserOptions: {
        project: ["./tsconfig.json", "./tsconfig.node.json", "./tsconfig.bun.json"],
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    files: ["*.config.ts", "scripts/**/*.ts"],
    languageOptions: {
      globals: {
        ...globals.node,
      },
    },
  },
  {
    files: ["src/**/*.ts"],
    languageOptions: {
      globals: {
        ...globals.serviceworker,
        // NOTE: `cf workers types`が生成するグローバルの型
        CryptoKeyPair: "readonly",
        Env: "readonly",
        ExportedHandler: "readonly",
      },
    },
  },
  {
    files,
    extends: cffnpwrConfig(),
  },
]);
