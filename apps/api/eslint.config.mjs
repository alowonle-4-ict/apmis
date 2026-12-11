import tseslint from "typescript-eslint";

export default tseslint.config(...tseslint.configs.recommended, {
  files: ["**/*.ts"],
  rules: {
    "@typescript-eslint/no-explicit-any": "error",
    "@typescript-eslint/no-unused-vars": ["error", { "argsIgnorePattern": "^_" }]
  }
}, {
  // Vercel function entry: plain CommonJS that loads the esbuild bundle.
  files: ["api/index.js"],
  languageOptions: { sourceType: "commonjs", globals: { module: "writable", require: "readonly" } },
  rules: { "@typescript-eslint/no-require-imports": "off" }
});
