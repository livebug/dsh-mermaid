# dsh-mermaid

在 DeepSeek Harness 的**对话（Chat）**和右侧栏的 **Markdown 预览**里，把 `mermaid` 代码块渲染成图表。

[English](README.md) | 中文

![对话回复里的 Mermaid 流程图被渲染成带边框的图表](docs/preview.svg)

DSH 的 Markdown 由共享原语渲染：对话流暴露了按语言分发的围栏 slot，而文档预览没有这个位置。所以这个 bundle 还自带一个 Markdown 文档查看器，把围栏交给同一个渲染层。

## 功能

- 对话回复和 `.md` 文件右侧栏预览里的每个 `mermaid` 围栏都渲染成图表。
- 运行时随插件打包：不需要联网，也不需要额外安装。
- 运行时是懒加载分包，第一次出现图表时才拉取，普通对话零成本。
- 流式输出中、语法出错时保留原代码块；出错时给一行本地化提示，原始报错收进**详情**。
- 跟随亮/暗主题，切换主题会重绘且不会闪回源码；图表保持原始宽度，过宽时在框内横向滚动。
- 配色比原生主题更丰富（蓝 / 青 / 琥珀 / 紫），覆盖节点、子图、连线、时序参与者和饼图、Git 图；图内 `classDef`/`style` 仍逐节点优先。
- 原始代码块保留在**源码**折叠里，随时可查看、复制。

## 前置条件

- 带 Chat 视图的 DSH Web profile（在 DSH `0.2.2-rc.5` 上验证）。
- 组合里需要有 `conversation.chat.markdown.fence` 客户端 slot 和 `locale` 客户端服务，标准 web bundle 都自带。

## 安装

在**插件**页：**已安装 → 添加插件**，粘贴仓库地址：

```text
https://github.com/livebug/dsh-mermaid
```

或者交给 `plugin_manager`：

```text
install_bundle  target: git+https://github.com/livebug/dsh-mermaid.git
```

本地开发：把 `install_bundle` 指向这个目录，会以链接方式安装，改动经 HMR 即时生效。

安装后，发一条包含下面代码块的回复即可看到效果：

````markdown
```mermaid
flowchart LR
  A[提问] --> B[渲染] --> C[图表]
```
````

## 行为

| 情况 | 结果 |
|---|---|
| 已落定的回复含 `mermaid` 围栏 | 渲染成图，附**源码**折叠 |
| 回复仍在流式输出 | 显示代码块（不解析半成品，也不报错闪动） |
| Mermaid 语法错误 | 代码块 + 一行提示，原始报错在**详情**里 |
| 亮/暗主题切换 | 按新配色重绘，不闪回源码 |
| 超宽图 | 保持原始宽度，在框内横向滚动 |
| 同一处多张图 | 每张渲染一次，按配色缓存 |
| 右侧栏预览 `.md` 文件 | 渲染成图（由本插件的 Markdown 查看器提供） |
| `.md` 开头的 YAML frontmatter | 原样文本显示（内置查看器是字段列表） |
| 导出的 Markdown | 不覆盖，仍是代码块 |

默认紧凑排版、字号 13px；想调整就改 [`client.js`](client.js) 里的 `COMPACT` 和
`COMPACT_FONT_SIZE`。

## 实现

```mermaid
flowchart LR
  F["mermaid 围栏"] --> C{"所在表面"}
  C -- "对话流" --> S["conversation.chat.markdown.fence<br/>key = mermaid"]
  C -- "右侧栏 .md 预览" --> V["extension 档 Markdown 查看器<br/>MarkdownDelegateProvider.renderCode"]
  S --> L["共享围栏层"]
  V --> L
  L -- "首个图表" --> R["require.async<br/>client.mermaid.js"]
  R --> M["mermaid.render(id, source)"]
  M --> D["带边框的 SVG 块"]
  L -. "流式输出 / 语法错误" .-> K["保留代码块"]
```

- `client.js` 在对话流里为小写围栏语言 `mermaid` 注册一个 `hoc` 层，并注册 `dsh-mermaid` 客户端语言命名空间。
- 右侧栏：注册一个 `extension` 档的文档查看器（`md` / `markdown`），优先级高于内置查看器；它把共享的 `MarkdownText` 原语包进 `MarkdownDelegateProvider`（对话流之外围栏唯一的入口），并复用同一个围栏层。
- `client.mermaid.js` 是提交进仓库的 Mermaid 运行时：vendor 代码在 chunk 顶层执行，再由模块加载器注册把 `globalThis.mermaid` 交给围栏层。

## 开发

插件本体是纯 JavaScript，`client.js` 不需要构建。

运行时 chunk 已提交，git 安装无需构建；只有换 Mermaid 版本时才重建：

```sh
node scripts/build-mermaid-chunk.mjs          # 默认 11.17.2
node scripts/build-mermaid-chunk.mjs 11.18.0  # 指定版本
```

脚本用 `npm pack` 下载对应版本，保持 `dist/mermaid.min.js` 原样，并刷新
`THIRD-PARTY-NOTICES.md`。

## 目录

| 路径 | 作用 |
|---|---|
| `package.json` | bundle 清单：`dsh.bundle` patch 与 `dsh.client` 客户端声明 |
| `cordis.patch.yml` | 插入 `dsh-mermaid` 插件行 |
| `index.js` | Host 半部（无行为） |
| `client.js` | 围栏层、右侧栏 Markdown 查看器、图表渲染、文案 |
| `client.mermaid.js` | 已提交的 Mermaid 运行时 chunk（约 3.5 MB） |
| `locale/*.json` | 插件管理器用的标题、描述、详情文档路径 |
| `docs/` | 详情文档与唯一一张预览图 |
| `icon.svg` | 插件图标 |
| `scripts/build-mermaid-chunk.mjs` | 重建运行时 chunk |

## 许可

MIT，见 [`LICENSE`](LICENSE)。内置的 Mermaid 运行时同样为 MIT，见
[`THIRD-PARTY-NOTICES.md`](THIRD-PARTY-NOTICES.md)。
