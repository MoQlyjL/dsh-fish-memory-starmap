/**
 * soul.js —— 只读地看鱼的记忆库，把它折成一张图。
 *
 * 边界：这里**只跑 SELECT**，不写 soul.db。星图是镜子，不是第二个脑子；
 * 真要往她的记忆里写东西，走她自己的接口（见 host.js 的 handover）。
 */
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const SOUL_PATH = join(homedir(), '.dsh', 'fish-soul', 'soul.db');

const NOISE = new Set([
  '的', '了', '在', '是', '我', '有', '和', '就', '不', '人', '都', '一', '一个',
  '上', '也', '很', '到', '说', '要', '去', '你', '会', '着', '没有', '看', '好',
  '自己', '这', '他', '她', '它', '们', '吗', '吧', '呢', '啊', '呀', '嘛', '哦',
  '一个', '这个', '那个', '什么', '怎么', '可以', '现在', '今天', '明天', '昨天',
]);

const KIND_CN = { fact: 'fact', event: 'event', feeling: 'feeling' };

/** 只读打开；库不在 / 打不开就返回 null（星图退化成空图，不抛）。 */
export function openSoul(path = SOUL_PATH) {
  if (!existsSync(path)) return null;
  try {
    return new DatabaseSync(path, { readOnly: true });
  } catch {
    try { return new DatabaseSync(path); } catch { return null; }
  }
}

/** 读活跃记忆（最近的 + 重要的），最多 limit 条。 */
export function readMemories(db, limit = 400) {
  if (!db) return [];
  try {
    return db.prepare(`
      SELECT id, owner_id, channel, channel_id, kind, content, keywords, importance,
             emotion, created_at, updated_at, recall_count
      FROM memory
      WHERE status = 'active' AND valid_to IS NULL
      ORDER BY importance DESC, COALESCE(last_recalled_at, updated_at) DESC
      LIMIT ?
    `).all(limit);
  } catch { return []; }
}

export function countMemories(db) {
  if (!db) return 0;
  try {
    return Number(db.prepare("SELECT COUNT(*) AS n FROM memory WHERE status = 'active' AND valid_to IS NULL").get()?.n ?? 0);
  } catch { return 0; }
}

export function readPersons(db) {
  if (!db) return [];
  try {
    return db.prepare(`
      SELECT canonical_id, qq_uin, douyin_uid, display_name, aliases, relation_stage,
             interaction_count, first_seen_at, last_seen_at, affinity
      FROM person WHERE deleted_at IS NULL
    `).all();
  } catch { return []; }
}

export function readChatSessions(db) {
  if (!db) return [];
  try {
    return db.prepare(`
      SELECT id, channel, channel_id, session_id, title, created_at, last_inbound_at, status
      FROM chat_session WHERE status = 'active'
    `).all();
  } catch { return []; }
}

/** 按 owner（canonical_id / qq / douyin uid）找一个人。 */
export function resolveOwner(db, raw) {
  const v = String(raw ?? '').trim();
  if (!v) return null;
  if (!db) return null;
  try {
    const row = db.prepare(`
      SELECT canonical_id FROM person
      WHERE deleted_at IS NULL AND (canonical_id = ? OR qq_uin = ? OR douyin_uid = ? OR bili_uid = ?)
      LIMIT 1
    `).get(v, v, v, v);
    return row ? String(row.canonical_id) : null;
  } catch { return null; }
}

function splitTokens(keywords) {
  return String(keywords ?? '').split(/\s+/).filter(w => w.length >= 2 && !NOISE.has(w));
}

function clip(s, n) {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  return t.length > n ? t.slice(0, n - 1) + '…' : t;
}

/**
 * 记忆 + 人 + 会话 → 星图。
 * 节点：人 / 记忆 / 话题；边：人—记忆、记忆—话题。
 */
export function buildGraph({ memories = [], persons = [], sessions = [], now = Date.now(), maxTopics = 48 } = {}) {
  const nodes = [];
  const edges = [];
  const personIds = new Set();

  for (const p of persons) {
    const id = 'p:' + p.canonical_id;
    personIds.add(p.canonical_id);
    nodes.push({
      id,
      kind: 'person',
      label: p.display_name || p.canonical_id,
      stage: p.relation_stage || '',
      weight: Math.max(1, Math.min(20, Number(p.interaction_count) || 1)),
      at: Number(p.last_seen_at) || Number(p.first_seen_at) || null,
      text: '认识 ' + fmtSpan(p.first_seen_at, now) + '，聊过 ' + (Number(p.interaction_count) || 0) + ' 次'
        + (p.relation_stage ? '，现在算「' + p.relation_stage + '」' : ''),
    });
  }

  // 话题：全库词频，取有区分度的
  const df = new Map();
  const memTokens = new Map();
  for (const m of memories) {
    const toks = [...new Set(splitTokens(m.keywords))];
    memTokens.set(m.id, toks);
    for (const t of toks) df.set(t, (df.get(t) ?? 0) + 1);
  }
  const topics = [...df.entries()]
    .filter(([w, n]) => n >= 2 && w.length <= 12)
    .sort((a, b) => b[1] - a[1])
    .slice(0, maxTopics);
  const topicSet = new Set(topics.map(([w]) => w));
  for (const [w, n] of topics) {
    nodes.push({ id: 't:' + w, kind: 'topic', label: w, weight: n, at: null, text: '出现在 ' + n + ' 条记忆里' });
  }

  // 鱼的 owner 有两种写法：'master' 和 'user:master'；'self' 是她自己。先归一，边才不会丢。
  const ownerKey = (v) => String(v ?? '').replace(/^user:/, '');
  const ownerOf = new Map(persons.map(p => [p.canonical_id, p]));
  if (memories.some(m => ownerKey(m.owner_id) === 'self') && !ownerOf.has('self')) {
    ownerOf.set('self', { canonical_id: 'self' });
    nodes.push({ id: 'p:self', kind: 'person', label: '鱼自己', stage: '', weight: 4, at: null, text: '这条线是她自己说过的话' });
  }
  for (const m of memories) {
    const owner = ownerKey(m.owner_id);
    const id = 'm:' + m.id;
    const ts = Number(m.created_at) || Number(m.updated_at) || null;
    nodes.push({
      id,
      kind: KIND_CN[m.kind] || 'fact',
      label: clip(m.content, 30),
      text: String(m.content ?? ''),
      importance: Number(m.importance) || 1,
      emotion: Number(m.emotion) || 0,
      channel: m.channel === 'douyin' ? '抖音' : m.channel === 'qq' ? 'QQ' : m.channel === 'manual' ? '手动' : (m.channel || ''),
      at: ts,
      owner: m.owner_id,
      weight: 1 + (Number(m.importance) || 1),
    });
    if (ownerOf.has(owner)) edges.push({ source: 'p:' + owner, target: id, w: 2 });

    const toks = (memTokens.get(m.id) || []).filter(t => topicSet.has(t)).slice(0, 3);
    for (const t of toks) edges.push({ source: id, target: 't:' + t, w: 1 });
  }

  return {
    nodes,
    edges,
    stats: {
      memories: memories.length,
      people: persons.length,
      topics: topics.length,
      sessions: sessions.length,
      generatedAt: now,
    },
  };
}

function fmtSpan(first, now) {
  const a = Number(first) || 0, b = Number(now) || Date.now();
  if (!a) return '不知道多久';
  const d = Math.max(0, Math.round((b - a) / 86_400_000));
  if (d < 1) return '今天';
  if (d < 31) return d + ' 天';
  return Math.round(d / 30) + ' 个月';
}

export function loadGraph({ limit = 400, now = Date.now() } = {}) {
  const db = openSoul();
  try {
    const memories = readMemories(db, limit);
    const persons = readPersons(db);
    const sessions = readChatSessions(db);
    const total = countMemories(db);
    const g = buildGraph({ memories, persons, sessions, now });
    g.stats.totalMemories = total;
    return g;
  } finally {
    try { db?.close?.(); } catch { /* 已关 */ }
  }
}
