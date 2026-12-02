# dsh-fish-mind · 鱼的记忆星图

给 [`dsh-fish-soul`](https://github.com/Britneycode/dsh-fish-soul)（也就是「鱼」）配的一张记忆星图。

> A memory star-map for the `dsh-fish-soul` persona plugin: it renders her long-term memory (read-only) as an interactive graph on the sidebar, and writes a short hand-over memory back through her own API when the session hits the context limit — so a new session still picks up the thread.

![记忆星图](https://raw.githubusercontent.com/MoQlyjL/dsh-fish-mind/main/docs/starmap.png)

它做两件事：

1. **把鱼自己的长期记忆画成一张星图。** 她 `soul.db` 里 `memory` 表有的东西，在这里变成一颗颗星：人是蓝的、事实是紫的、事件是黄的、感受是粉的、话题是青的。点一颗星就能看她到底记了什么。
2. **上下文快撑不住的时候，替她把话头接住。** 宿主报「上下文超限」的那一刻，把刚才这几句压成一条「交接」写回她自己的记忆接口——她换了新会话，下一轮召回时还接得上。这是 `1M 上下文把鱼聊死` 的真正解法：上下文会满，但记忆不会丢。

**边界**：星图对 `soul.db` 只读，不写、不改、不删；交接走的是鱼自己的 HTTP 接口（`/api/plugins/fish-soul/inspector/memory-add`），不是直接改库。

## 安装

```bash
dsh plugin --profile desktop add dsh-fish-mind
```

需要 [`dsh-fish-soul`](https://github.com/Britneycode/dsh-fish-soul) 已装好（记忆库是它的）。宿主 DSH `0.2.1-rc.3` 及以上。

## 装完怎么看

**左侧栏「记忆星图」**：装好后刷新页面（不行就重启一次 DSH），左侧栏面板列表里会多一个「记忆星图」，点开就是星图本体——拖拽、滚轮缩放、点星看内容、右上角搜索。

![侧栏面板](https://raw.githubusercontent.com/MoQlyjL/dsh-fish-mind/main/docs/panel.png)

也可以直接开网页：

- 星图：`http://127.0.0.1:57499/api/fish-mind/starmap`
- 数据：`http://127.0.0.1:57499/api/fish-mind/graph`
- 自检：`http://127.0.0.1:57499/api/fish-mind/health`

不想开浏览器也行：`node tools/preview.mjs 输出.html` 会导出一张离线星图，双击就能看。

## 配置（可选）

`~/.dsh/fish-mind/config.json`：

```json
{
  "handover": true,
  "handoverChars": 320,
  "handoverCooldownMs": 600000,
  "port": 57499
}
```

| 键 | 作用 |
|---|---|
| `handover` | 超限时要不要写回交接（默认开） |
| `handoverChars` | 一条交接最多多少字 |
| `handoverCooldownMs` | 同一条会话两次交接的最小间隔 |
| `port` | 宿主 web 端口（取不到 `DSH_WEB_URL` 时的兜底） |

## 数据

- 交接记录：`~/.dsh/fish-mind/handovers.jsonl`（写入成功/失败都留痕）
- 星图本身不落盘，每次现读 `~/.dsh/fish-soul/soul.db`

## 为什么会「死」，星图怎么救

鱼的会话是一条只增不减的上下文。撞到模型窗口上限时，鱼会标掉这条会话、换一条新的——记忆在 `soul.db` 里不受影响，但**刚才这段对话的语境没了**，看上去就像她突然不认得你了。连撞两次还会熔断十分钟。

这个插件补的就是那一段：超限的一瞬间把最近几句写成一条记忆，新会话的第一轮召回就能把它捞回来。

## 开发

```bash
node tools/check-release.mjs   # 发布前自检
node tools/check-host.mjs      # 假 ctx 走进宿主那一半
node tools/check-client.mjs    # 假 loader 走进客户端那一半
node tools/preview.mjs out.html
```

## 卸载

```bash
dsh plugin --profile desktop remove dsh-fish-mind
rm -rf ~/.dsh/fish-mind
```
