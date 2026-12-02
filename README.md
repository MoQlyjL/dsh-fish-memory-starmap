# dsh-fish-memory-starmap · 能刷抖音的大肥鱼 · 记忆星图

给 [`dsh-fish-soul`](https://github.com/Britneycode/dsh-fish-soul)（也就是**能刷抖音的大肥鱼**）做的记忆星图。

> A memory star map for the Douyin "big fat fish" persona (`dsh-fish-soul`): her long-term memory becomes an interactive map, and the last thread is handed over before a session overflows — so the fish survives context resets, forgets what doesn't matter, and keeps what does.

![记忆星图](https://raw.githubusercontent.com/MoQlyjL/dsh-fish-memory-starmap/main/docs/live.png)

## 它解决什么

大肥鱼的记忆本来就在 `soul.db` 里，但一直是一张看不见的表。这个插件把那份记忆**整合成一张记忆星图**，并且在她上下文撑不住的时候，替她**续上一次命**：

1. **整合成星图。** 人是蓝的、事实是紫的、事件是黄的、感受是粉的、话题是青的。哪条线连着她和谁、哪件事和哪个话题有关，一眼就能看出来。点一颗星看全文，缩放到一定程度才显示细节，不糊成一片。
2. **让她活得更久。** 会话撞到上下文上限时，宿主会把旧会话换掉——记忆还在，但刚才聊到哪儿没了，看上去就像她突然断片。插件在超限那一刻把最近几句压成一条「交接」写回她自己的记忆接口，新会话第一轮召回就能接上。
3. **该忘的忘，该记的亮着。** 星图的亮度按重要度和最近被想起的时间来：不重要的事慢慢沉下去，和主人的回忆、答应过的事始终亮着。忘掉不等于删掉，只是沉到星图外围。

**边界**：星图对 `soul.db` 只读，不写、不改、不删；交接走的是大肥鱼自己的 HTTP 接口（`/api/plugins/fish-soul/inspector/memory-add`），不直接改库。

## 安装

```bash
dsh plugin --profile desktop add dsh-fish-memory-starmap
```

需要 [`dsh-fish-soul`](https://github.com/Britneycode/dsh-fish-soul) 已装好（记忆库是它的）。宿主 DSH `0.2.1-rc.3` 及以上。

## 装完怎么看

**左侧栏「大肥鱼的记忆星图」**：装好后刷新页面（不行就重启一次 DSH），左侧栏面板列表里会多出这一项，点开就是星图本体——拖拽、滚轮缩放、点星看内容、右上角搜索。

![侧栏面板](https://raw.githubusercontent.com/MoQlyjL/dsh-fish-memory-starmap/main/docs/panel.png)

也可以直接开网页：

- 星图：`http://127.0.0.1:57499/api/fish-mind/starmap`
- 数据：`http://127.0.0.1:57499/api/fish-mind/graph`
- 自检：`http://127.0.0.1:57499/api/fish-mind/health`

端口按你实际的宿主端口替换（`/health` 里能看到插件读的是哪个 web 端口）。不想开浏览器也行：`node tools/preview.mjs 输出.html` 会导出一张离线星图。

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
| `port` | 兜底端口（宿主重启换端口时，会自动用请求里带的 Host） |

## 数据

- 交接记录：`~/.dsh/fish-mind/handovers.jsonl`（成功/失败都留痕）
- 星图本身不落盘，每次现读 `~/.dsh/fish-soul/soul.db`

## 为什么她会「断片」，星图怎么救

大肥鱼的会话是一条只增不减的上下文。撞到模型窗口上限时，会话会被标掉、换一条新的——记忆在 `soul.db` 里不受影响，但**刚才这段对话的语境没了**，看上去就像她突然不认得你了。连撞两次还会熔断十分钟。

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
dsh plugin --profile desktop remove dsh-fish-memory-starmap
rm -rf ~/.dsh/fish-mind
```