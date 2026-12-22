// How much woodnote adds to a page, minified and gzipped, for what a page imports. A bundler leaves
// out what isn't imported. Fails if any is over its budget, so CI notices when the package grows.
// Run after npm run build: node scripts/size.mjs
import { build } from "esbuild";
import { gzipSync } from "node:zlib";

const CASES = [
  { name: "playSound", code: `import { playSound } from "./dist/index.js"; playSound("tap");`, budget: 8.5 },
  {
    name: "attachSounds and bindSoundToggle",
    code: `import { attachSounds, bindSoundToggle } from "./dist/index.js"; attachSounds(); bindSoundToggle(document.body);`,
    budget: 10.5,
  },
  {
    name: "React: useSoundCues and SoundToggle",
    code: `import { useSoundCues, SoundToggle } from "./dist/react.js"; console.log(useSoundCues, SoundToggle);`,
    budget: 11.5,
  },
  { name: "everything", code: `import * as all from "./dist/index.js"; console.log(all);`, budget: 12.5 },
];

let over = false;
const rows = [];
for (const { name, code, budget } of CASES) {
  const result = await build({
    stdin: { contents: code, resolveDir: process.cwd(), loader: "js" },
    bundle: true,
    minify: true,
    write: false,
    format: "esm",
    external: ["react"],
    logLevel: "silent",
  });
  const bytes = result.outputFiles[0].contents;
  const kb = gzipSync(bytes, { level: 9 }).length / 1024;
  if (kb > budget) over = true;
  rows.push(`${name.padEnd(38)} ${kb.toFixed(1).padStart(5)} kB  (budget ${budget} kB)${kb > budget ? "  OVER" : ""}`);
}
console.log(rows.join("\n"));
if (over) process.exit(1);
