# dsh-mermaid

Render Mermaid fences in the DeepSeek Harness **Chat** flow as diagrams.

English | [中文](README.zh.md)

![A Chat reply whose Mermaid flowchart renders as a diagram inside a bordered frame](docs/preview.svg)

DSH leaves Markdown fences to the active Chat view. Without a layer for a
language, a `mermaid` fence stays a code block; this bundle registers that layer
with a bundled Mermaid runtime.

## What it does

- Turns every settled `mermaid` fence in the Chat flow into a diagram.
- Ships the runtime inside the plugin: no internet access, no extra install.
- Loads the runtime chunk lazily on the first diagram, so pages without Mermaid
  fences pay nothing.
- Keeps the plain code block while a reply streams and after a syntax error; a
  failure shows a short localized note with the raw reason in a **Details**
  disclosure.
- Follows light/dark mode, re-renders on a theme switch, keeps diagrams at their
  natural width, and scrolls a wide one inside its frame.
- Keeps the original fence one click away in a **Source** disclosure.

## Requirements

- DSH Web profile with the Chat view (tested on DSH `0.2.2-rc.5`).
- The composition must provide the `conversation.chat.markdown.fence` client slot
  and the `locale` client service, both of which the standard web bundle ships.

## Install

From the **Plugins** page: **Installed → Add plugin**, then paste the repository
address:

```text
https://github.com/livebug/dsh-mermaid
```

Or hand the bundle to `plugin_manager`:

```text
install_bundle  target: git+https://github.com/livebug/dsh-mermaid.git
```

Local development: point `install_bundle` at this directory instead, which links
the checkout so edits reload through HMR.

After installing, send a reply that contains a fence like this:

````markdown
```mermaid
flowchart LR
  A[Ask] --> B[Render] --> C[Diagram]
```
````

## Behaviour

| Situation | Result |
|---|---|
| Settled reply with a `mermaid` fence | Diagram, with a **Source** disclosure |
| Reply still streaming | Code block (no half-parsed diagram, no error flash) |
| Invalid Mermaid syntax | Code block + short note, raw reason in **Details** |
| Light/dark switch | Diagram re-renders in the new palette without flashing source |
| Very wide diagram | Natural width, horizontal scroll inside the frame |
| Many diagrams in one reply | Each renders once; results are cached per palette |
| Right-sidebar Markdown preview | Not covered — still a code block |
| Exported Markdown | Not covered — still a code block |

Compact spacing and a 13 px label size are the defaults; see `COMPACT` and
`COMPACT_FONT_SIZE` in [`client.js`](client.js) to tune them.

## How it works

```mermaid
flowchart LR
  A["mermaid fence"] --> B["conversation.chat.markdown.fence<br/>key = mermaid"]
  B --> C["client.js layer"]
  C -- "first diagram" --> D["require.async<br/>client.mermaid.js"]
  D --> E["mermaid.render(id, source)"]
  E --> F["SVG in the framed block"]
  C -. "streaming / syntax error" .-> G["code block retained"]
```

- `client.js` registers one `hoc` layer for the lowercased fence language
  `mermaid`, plus the `dsh-mermaid` client locale namespace.
- `client.mermaid.js` is the committed Mermaid runtime: the vendor build runs at
  chunk top level and the loader registration hands `globalThis.mermaid` to the
  layer.

## Development

The plugin half is plain JavaScript; no build step is needed for `client.js`.

The runtime chunk is committed so a Git install works without building. Rebuild
it only to move to another Mermaid release:

```sh
node scripts/build-mermaid-chunk.mjs          # pinned 11.17.2
node scripts/build-mermaid-chunk.mjs 11.18.0  # explicit release
```

The script downloads the release with `npm pack`, keeps `dist/mermaid.min.js`
unmodified, and refreshes `THIRD-PARTY-NOTICES.md`.

## Files

| Path | Role |
|---|---|
| `package.json` | Bundle manifest: `dsh.bundle` patch and `dsh.client` bundle |
| `cordis.patch.yml` | Inserts the `dsh-mermaid` plugin row |
| `index.js` | Host half (no behaviour) |
| `client.js` | Chat fence layer, diagram rendering, locale copy |
| `client.mermaid.js` | Committed Mermaid runtime chunk (about 3.5 MB) |
| `locale/*.json` | Plugin Manager title, description, and detail document |
| `docs/` | Detail document and its single preview image |
| `icon.svg` | Plugin icon |
| `scripts/build-mermaid-chunk.mjs` | Rebuilds the runtime chunk |

## License

MIT — see [`LICENSE`](LICENSE). The bundled Mermaid runtime is MIT-licensed; see
[`THIRD-PARTY-NOTICES.md`](THIRD-PARTY-NOTICES.md).
