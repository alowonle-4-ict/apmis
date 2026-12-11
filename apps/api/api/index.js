// Vercel function entry. Every path is rewritten here by vercel.json; the bundled Nest app routes /api/v1/*.
// Built by `node scripts/bundle-vercel.mjs` (see the project's build command).
module.exports = require("../dist/vercel/handler.cjs").default;
