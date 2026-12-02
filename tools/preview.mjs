/**
 * 把当前的鱼记忆库导出成一张可以双击打开的静态星图（不需要宿主、不需要重启）。
 * 用法：node tools/preview.mjs [输出路径]
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadGraph } from '../lib/soul.js';

const here = dirname(fileURLToPath(import.meta.url));
const tpl = readFileSync(join(here, '..', 'lib', 'starmap.html'), 'utf8');
const graph = loadGraph({ limit: 400 });

const html = tpl.replace('/*__DATA__*/ null', JSON.stringify(graph));
const out = process.argv[2] || join(homedir(), '.dsh', 'fish-mind', 'starmap-preview.html');
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, html, 'utf8');

console.log(JSON.stringify({
  out,
  stats: graph.stats,
  nodes: graph.nodes.length,
  edges: graph.edges.length,
}, null, 2));
