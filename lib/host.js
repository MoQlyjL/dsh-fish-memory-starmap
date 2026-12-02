/**
 * dsh-fish-mind —— 给「鱼」做的记忆星图（只读 + 交接桥）。
 *
 * 两件事：
 *   1) 把鱼自己的长期记忆（soul.db 的 memory 表）折成一张星图，挂在
 *      /api/fish-mind/starmap，随时能看。**只读**，不改她的库。
 *   2) 上下文快撑不住的那一刻（宿主报超限），把刚才这段对话压成一句
 *      「交接」写回她自己的记忆接口，让她换会话之后还接得上。
 *
 * 为什么不去改鱼的提示词：她本来每轮就按记忆召回，写回记忆 = 她自然会想起来。
 * 这样鱼升级也不会把这里的东西冲掉。
 */
import { existsSync, mkdirSync, readFileSync, appendFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadGraph, openSoul, readChatSessions, resolveOwner } from './soul.js';

export const name = 'fish-mind';
export const inject = ['webServer'];

const HERE = dirname(fileURLToPath(import.meta.url));
const HOME = process.env.FISH_MIND_HOME || join(homedir(), '.dsh', 'fish-mind');
const API_PREFIX = '/api/fish-mind';
const STATE = { watcher: false, events: 0, origin: '' };

const DEFAULTS = {
  enabled: true,
  handover: true,        // 上下文超限时写回一条交接
  handoverChars: 320,    // 交接记忆最长多少字
  handoverCooldownMs: 10 * 60_000,
  port: 57499,           // 宿主 web 端口（自动探测失败时的兜底）
};

function log(ctx, level, msg) {
  try { ctx?.logger?.[level]?.(msg); } catch { /* 忽略 */ }
}

function readConfig() {
  try {
    const p = join(HOME, 'config.json');
    if (!existsSync(p)) return { ...DEFAULTS };
    return { ...DEFAULTS, ...JSON.parse(readFileSync(p, 'utf8')) };
  } catch { return { ...DEFAULTS }; }
}

function ensureDir() {
  try { mkdirSync(HOME, { recursive: true }); } catch { /* 忽略 */ }
}

function appendLog(file, obj) {
  try {
    ensureDir();
    appendFileSync(join(HOME, file), JSON.stringify({ at: Date.now(), ...obj }) + '\n', 'utf8');
  } catch { /* 忽略 */ }
}

/* ───────────────────────── 会话观察 ───────────────────────── */

/** 只在鱼的会话上工作：她的会话 id 是 fish-soul-*。 */
function isFishSession(sessionId) {
  return String(sessionId ?? '').startsWith('fish-soul-');
}

function textOf(message) {
  if (!message || typeof message !== 'object') return '';
  const parts = message.content ?? message.parts ?? message.text ?? '';
  if (typeof parts === 'string') return parts;
  if (Array.isArray(parts)) {
    return parts.map((p) => typeof p === 'string' ? p : (p?.text ?? '')).join('');
  }
  return String(parts ?? '');
}

function looksLikeOverflow(reason) {
  // ⚠️ Error 实例 JSON.stringify 出来是 {}，必须把 message 单独捞出来。
  const err = reason?.error ?? reason?.cause ?? null;
  const parts = [
    typeof reason === 'string' ? reason : '',
    reason?.message, reason?.reason, reason?.detail,
    err?.message, err?.code, err?.name,
    (() => { try { return JSON.stringify(reason ?? ''); } catch { return ''; } })(),
  ];
  const s = parts.filter(Boolean).join(' ').toLowerCase();
  return /context.{0,24}(length|window|limit)|too many tokens|maximum context|prompt is too long|token.{0,10}limit|上下文.{0,12}(超|满|长)|超出.{0,8}窗口/.test(s);
}

function makeWatcher(ctx, config) {
  const buffers = new Map();      // sessionId -> { msgs:[], turns, lastAt }
  const lastHandover = new Map(); // sessionId -> ts
  const MAX_MSGS = 12;

  const pushMsg = (sessionId, role, text) => {
    const t = String(text ?? '').replace(/\s+/g, ' ').trim();
    if (!t) return;
    const cur = buffers.get(sessionId) ?? { msgs: [], turns: 0, lastAt: 0 };
    cur.msgs.push({ role, text: t.slice(0, 600) });
    if (cur.msgs.length > MAX_MSGS) cur.msgs.splice(0, cur.msgs.length - MAX_MSGS);
    cur.lastAt = Date.now();
    buffers.set(sessionId, cur);
  };

  const composeHandover = (sessionId) => {
    const cur = buffers.get(sessionId);
    if (!cur || cur.msgs.length === 0) return '';
    const lines = cur.msgs.slice(-6).map((m) => (m.role === 'user' ? '他：' : '我：') + m.text);
    let body = lines.join('；');
    const head = '（上下文交接）刚才聊到 —— ';
    const cap = Math.max(120, Number(config.handoverChars) || 320);
    if (head.length + body.length > cap) body = body.slice(0, Math.max(40, cap - head.length - 1)) + '…';
    return head + body;
  };

  const ownerOfSession = (sessionId) => {
    const db = openSoul();
    try {
      const row = readChatSessions(db).find((r) => String(r.session_id) === String(sessionId));
      if (!row) return null;
      const m = String(row.channel_id ?? '').match(/(\d{4,})/);
      const byUid = m ? resolveOwner(db, m[1]) : null;
      return byUid || resolveOwner(db, row.channel_id) || null;
    } catch { return null; } finally {
      try { db?.close?.(); } catch { /* 已关 */ }
    }
  };

  // 端口不写死：宿主重启会换端口（57499 -> 59429）。优先用真的请求里带上来的 Host。
  const baseUrl = () => {
    const envUrl = String(process.env.DSH_WEB_URL || '').replace(/\/+$/, '');
    if (/^https?:\/\//.test(envUrl)) return envUrl;
    if (STATE.origin) return STATE.origin;
    return 'http://127.0.0.1:' + (Number(config.port) || 57499);
  };

  const writeHandover = async (sessionId, why) => {
    if (!config.enabled || !config.handover) return;
    const last = lastHandover.get(sessionId) ?? 0;
    if (Date.now() - last < (Number(config.handoverCooldownMs) || 600000)) return;
    const content = composeHandover(sessionId);
    if (!content) return;
    const ownerId = ownerOfSession(sessionId) || 'master';
    lastHandover.set(sessionId, Date.now());

    const url = baseUrl() + '/api/plugins/fish-soul/inspector/memory-add';
    try {
      const r = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json; charset=utf-8' },
        body: JSON.stringify({ ownerId, content, kind: 'event', importance: 3 }),
        signal: AbortSignal.timeout(8000),
      });
      const j = await r.json().catch(() => ({}));
      appendLog('handovers.jsonl', { sessionId, ownerId, why, ok: j?.ok === true, id: j?.id ?? null, content });
      if (j?.ok) log(ctx, 'info', '[fish-mind] 交接已写回记忆 #' + j.id + '（' + why + '）');
      else log(ctx, 'warn', '[fish-mind] 交接写回失败：' + JSON.stringify(j).slice(0, 200));
    } catch (e) {
      appendLog('handovers.jsonl', { sessionId, ownerId, why, ok: false, error: String(e?.message ?? e) });
      log(ctx, 'warn', '[fish-mind] 交接写回异常：' + (e?.message ?? e));
    }
  };

  const onEvent = (session, event) => {
    STATE.events += 1;
    try {
      const sid = String(session?.id ?? '');
      if (!sid || !isFishSession(sid) || !event) return;
      const d = event.data ?? {};

      if (event.type === 'user/message') {
        const msg = d.message ?? d;
        const kind = String(msg?.source?.kind ?? '');
        // 宿主每轮都会追加 runtime-context / model-selection 这类注入，它们不是「聊的内容」。
        if (kind !== '' && !/^(user|douyin|qq|bili|proactive|fish-soul)/.test(kind)) return;
        pushMsg(sid, 'user', textOf(msg));
        return;
      }
      if (event.type === 'assistant/message') {
        if (d.interrupted) return;
        pushMsg(sid, 'assistant', textOf(d.message ?? d));
        return;
      }
      if (event.type === 'turn/end') {
        const reason = d.reason ?? {};
        const cur = buffers.get(sid);
        if (cur) cur.turns += 1;
        if (reason?.kind === 'error' && looksLikeOverflow(reason)) {
          void writeHandover(sid, 'overflow');
        }
      }
    } catch (e) {
      log(ctx, 'warn', '[fish-mind] 会话事件处理出错：' + (e?.message ?? e));
    }
  };

  return { onEvent, writeHandover, buffers };
}

/* ───────────────────────── 路由 ───────────────────────── */

function sendJson(res, obj, code = 200) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(body);
}

function registerRoutes(ctx) {
  let cache = { at: 0, data: null };
  const graphOf = () => {
    const now = Date.now();
    if (cache.data && now - cache.at < 5000) return cache.data;
    cache = { at: now, data: loadGraph({ now }) };
    return cache.data;
  };

  const handler = (req, res) => {
    let path = '/';
    try { path = new URL(req.url, 'http://x').pathname.slice(API_PREFIX.length) || '/'; } catch { /* 忽略 */ }
    try {
      const host = String(req.headers?.host || '');
      if (/^(127\.0\.0\.1|localhost):\d+$/.test(host)) STATE.origin = 'http://' + host;
    } catch { /* 忽略 */ }

    if (req.method === 'GET' && (path === '/' || path === '/starmap')) {
      try {
        const html = readFileSync(join(HERE, 'starmap.html'), 'utf8');
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
        res.end(html);
      } catch (e) {
        res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('星图页面读不出来：' + (e?.message ?? e));
      }
      return;
    }
    if (req.method === 'GET' && path === '/graph') {
      try { sendJson(res, graphOf()); } catch (e) { sendJson(res, { error: String(e?.message ?? e) }, 500); }
      return;
    }
    if (req.method === 'GET' && path === '/health') {
      const cfg = readConfig();
      sendJson(res, { ok: true, v: 2, home: HOME, soul: existsSync(join(homedir(), '.dsh', 'fish-soul', 'soul.db')), handover: cfg.handover === true, watcher: STATE.watcher, events: STATE.events });
      return;
    }
    sendJson(res, { error: 'not found' }, 404);
  };

  ctx.effect(() => ctx.webServer.register({ kind: 'prefix', path: API_PREFIX, handler }), 'dsh-fish-mind: api');
  log(ctx, 'info', '[fish-mind] 星图接口已挂到 ' + API_PREFIX + '/*');
}

/* ───────────────────────── 入口 ───────────────────────── */

export function apply(ctx, config) {
  const cfg = { ...DEFAULTS, ...(config && typeof config === 'object' ? config : {}), ...readConfig() };
  ensureDir();
  try {
    registerRoutes(ctx);
  } catch (e) {
    log(ctx, 'warn', '[fish-mind] 路由没挂上：' + (e?.message ?? e));
  }
  try {
    const watcher = makeWatcher(ctx, cfg);
    ctx.effect(() => {
      const off = ctx.on('session/event', (session, event) => watcher.onEvent(session, event), { global: true });
      return () => { try { off?.(); } catch { /* 已摘 */ } };
    }, 'dsh-fish-mind: session events');
    STATE.watcher = true;
    log(ctx, 'info', '[fish-mind] 会话交接桥已就绪（只盯 fish-soul-* 会话）');
  } catch (e) {
    log(ctx, 'warn', '[fish-mind] 交接桥没挂上：' + (e?.message ?? e));
  }
}
