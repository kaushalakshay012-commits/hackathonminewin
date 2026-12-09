import { build } from "esbuild";
import { cp, readFile, writeFile, mkdir, rm, readdir } from "node:fs/promises";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
const out = "release",
  stage = join(out, "site");
await rm(out, { recursive: true, force: true });
await mkdir(stage, { recursive: true });
await cp("dist", stage, { recursive: true });
await cp("netlify.toml", join(stage, "netlify.toml"));
await mkdir(join(stage, "scripts"), { recursive: true });
const entries = await readdir("dist");
await writeFile(
  join(stage, "package.json"),
  JSON.stringify(
    {
      name: "mydpyojana-prebuilt",
      version: "2.0.0",
      private: true,
      type: "module",
      scripts: { build: "node scripts/publish.mjs" },
    },
    null,
    2,
  ),
);
await writeFile(
  join(stage, "scripts/publish.mjs"),
  'import {cp,mkdir} from "node:fs/promises";\nawait mkdir("dist",{recursive:true});\nfor(const name of ' +
    JSON.stringify(entries) +
    ')await cp(name,"dist/"+name,{recursive:true});\n',
);
await build({
  entryPoints: ["netlify/functions/planner-brief.mts"],
  outfile: join(stage, "netlify/functions/planner-brief.mjs"),
  platform: "node",
  format: "esm",
  target: "node22",
  bundle: true,
  minify: true,
  legalComments: "eof",
});
const run = spawnSync("python3", ["scripts/archives.py"], { stdio: "inherit" });
if (run.status !== 0) process.exit(run.status ?? 1);
