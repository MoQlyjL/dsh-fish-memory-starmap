/**
 * 不上宿主，用假 ctx 把 host.js 走一遍：
 *   - 路由能不能挂上、/graph 能不能出数据；
 *   - 超限那一下，会不会把交接写回鱼的接口（fetch 打桩，不真的发）。
 * 用法：node tools/check-host.mjs
 */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const tmp = mkdtempSync(join(tmpdir(), 'fish-mind-check-'));
process.env.FISH_MIND_HOME = tmp;

const calls = [];
const handlers = new Map();
let sessionCb = null;

globalThis.fetch = async (url, init) => {
  calls.push({ url: String(url), body: JSON.parse(String(init?.body ?? '{}')) });
  return { ok: true, json: async () => ({ ok: true, id: 42 }) };
};

const ctx = {
  logger: { info: () => {}, warn: () => {}, error: () => {} },
  effect(fn) { const d = fn(); return () => { try { d?.(); } catch { /* 忽略 */ } }; },
  on(event, cb, opts) { if (event === 'session/event') sessionCb = cb; return () => { sessionCb = null; }; },
  webServer: {
    register({ path, handler }) { handlers.set(path, handler); return () => handlers.delete(path); },
  },
};

const mod = await import('../lib/host.js');
mod.apply(ctx, {});

if (typeof sessionCb !== 'function') throw new Error('session/event 没挂上');
if (!handlers.has('/api/fish-mind')) throw new Error('路由没挂上');

// 1) 图能出
const res = { code: 0, headers: null, body: '', writeHead(c, h) { this.code = c; this.headers = h; }, end(b) { this.body = String(b); } };
handlers.get('/api/fish-mind')({ method: 'GET', url: '/api/fish-mind/graph' }, res);
const graph = JSON.parse(res.body);
console.log('graph ok:', res.code, 'nodes=' + graph.nodes.length, 'edges=' + graph.edges.length, 'memories=' + graph.stats.memories);

// 2) 超限交接能写
const sid = 'fish-soul-check-1';
sessionCb({ id: sid }, { type: 'user/message', data: { message: { source: { kind: 'douyin' }, content: '在吗？今天有点累，想跟你说说话' } } });
sessionCb({ id: sid }, { type: 'assistant/message', data: { message: { content: '我在呢，慢慢说。' } } });
sessionCb({ id: sid }, { type: 'user/message', data: { message: { source: { kind: 'douyin' }, content: '工作上一堆破事，感觉自己撑不住了' } } });
sessionCb({ id: sid }, { type: 'assistant/message', data: { message: { content: '先别一个人扛着，跟我说说哪件最烦。' } } });
sessionCb({ id: sid }, { type: 'turn/end', data: { reason: { kind: 'error', error: new Error('maximum context length exceeded') } } });

await new Promise(r => setTimeout(r, 300));

if (calls.length === 0) throw new Error('超限后没有写回交接');
const c = calls[0];
console.log('handover ok:', c.url);
console.log('  ownerId=' + c.body.ownerId, 'kind=' + c.body.kind, 'importance=' + c.body.importance);
console.log('  content=' + c.body.content);

// 3) 非鱼会话不该触发
const before = calls.length;
sessionCb({ id: 'session-other' }, { type: 'turn/end', data: { reason: { kind: 'error', error: new Error('maximum context length exceeded') } } });
await new Promise(r => setTimeout(r, 100));
if (calls.length !== before) throw new Error('非鱼会话不该写交接');

console.log('all checks passed');
