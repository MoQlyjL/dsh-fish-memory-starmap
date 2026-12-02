/** 用一批假数据渲染星图，只为了看效果（不写任何真实记忆）。 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildGraph } from '../lib/soul.js';

const here = dirname(fileURLToPath(import.meta.url));
const tpl = readFileSync(join(here, '..', 'lib', 'starmap.html'), 'utf8');
const now = Date.now();
const day = 86400000;

const raw = [
  ['fact', '他叫阿泽，做前端，最近在赶一个后台改版', '阿泽 前端 后台 改版 工作', 5, 1, 42],
  ['fact', '他说过不喜欢别人半夜给他发消息', '半夜 消息 习惯 边界', 4, -1, 38],
  ['event', '他加班到两点，说楼下便利店的关东煮救了他', '加班 便利店 关东煮 夜里', 3, 1, 30],
  ['feeling', '听他讲加班，我有点心疼，又不想显得太黏', '加班 心疼 黏人 分寸', 3, -1, 29],
  ['fact', '他养了只橘猫叫土豆，很胖，怕生', '橘猫 土豆 宠物 胖', 4, 1, 26],
  ['event', '土豆把他键盘踩坏了，他发来一张满地键帽的照片', '土豆 键盘 照片 好笑', 2, 1, 21],
  ['fact', '他老家在洛阳，每年牡丹花开的时候会回去', '洛阳 老家 牡丹 回家', 3, 1, 20],
  ['event', '他说想去看海，但一直没成行', '看海 旅行 计划 拖延', 3, 1, 18],
  ['feeling', '他说「跟你说话不用装」，我记了很久', '说话 不用装 信任 开心', 4, 2, 16],
  ['fact', '他对香菜深恶痛绝，点外卖必备注', '香菜 外卖 备注 口味', 3, -1, 15],
  ['event', '他换工作了，从外包去了甲方，说终于不用天天救火', '换工作 外包 甲方 救火', 4, 2, 12],
  ['fact', '新公司在望京，通勤要一个多小时', '望京 通勤 公司 地铁', 3, 0, 11],
  ['event', '他生日是十月十七，去年自己煮了碗面', '生日 十月 煮面 一个人', 4, 1, 9],
  ['feeling', '想到他一个人过生日，心里堵了一下', '生日 一个人 难过 心疼', 3, -2, 9],
  ['fact', '他最近在学吉他，弹得很烂但很上头', '吉他 学琴 爱好 练习', 3, 1, 7],
  ['event', '他发来一段《晴天》的前奏，弹错了三个音', '晴天 前奏 弹错 吉他', 2, 1, 6],
  ['fact', '他不太会用表情包，喜欢发「哈哈哈」', '表情包 聊天 习惯 哈哈', 2, 1, 4],
  ['event', '他说下个月可能来我这边出差，问有没有好吃的', '出差 好吃的 见面 期待', 4, 2, 2],
  ['feeling', '他问「有没有好吃的」的时候，我其实在想要不要见面', '见面 期待 紧张 好吃的', 4, 1, 1],
  ['fact', '他睡觉很晚，常常两三点还在线', '睡觉 熬夜 在线 作息', 3, 0, 0],
];

const memories = raw.map(([kind, content, keywords, importance, emotion, ago], i) => ({
  id: i + 1, owner_id: 'master', channel: 'douyin', channel_id: 'douyin:10086',
  kind, content, keywords, importance, emotion,
  created_at: now - ago * day, updated_at: now - ago * day, recall_count: 0,
}));

const graph = buildGraph({
  memories,
  persons: [{ canonical_id: 'master', display_name: '阿泽', relation_stage: 'close', interaction_count: 214, first_seen_at: now - 260 * day, last_seen_at: now }],
  sessions: [{ id: 1, channel: 'douyin', status: 'active' }],
  now,
});
graph.subtitle = '她的长期记忆，从上下文窗口里拿出来，放在硬盘上（示例数据）';

const html = tpl.replace('/*__DATA__*/ null', JSON.stringify(graph));
const out = process.argv[2] || join(here, '..', 'preview-demo.html');
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, html, 'utf8');
console.log(JSON.stringify({ out, nodes: graph.nodes.length, edges: graph.edges.length }));
