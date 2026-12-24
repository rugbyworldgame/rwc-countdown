import { execFileSync } from 'node:child_process';
execFileSync('python3', [new URL('./render_world_cup.py', import.meta.url).pathname], {stdio:'inherit'});
execFileSync('python3', [new URL('./render_matches.py', import.meta.url).pathname], {stdio:'inherit'});
execFileSync('python3', [new URL('./sync_analytics.py', import.meta.url).pathname], {stdio:'inherit'});
import { cp, mkdir, readdir, rm } from 'node:fs/promises';
// GitHub Pages publishes root; .build is a complete local verification artifact.
const output = new URL('../.build/', import.meta.url);
await rm(output, {recursive:true, force:true});
await mkdir(output, {recursive:true});
const root = new URL('../', import.meta.url);
const names = (await readdir(root)).filter(name => /\.(html|js|svg|xml|txt)$/.test(name));
for (const name of [...names,'assets','video','library','match-center','multicast','data','checks']) await cp(new URL(name,root),new URL(name,output),{recursive:true});
console.log('Built all public pages and assets into .build.');
