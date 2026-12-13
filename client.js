/**
 * Mermaid rendering for DSH Markdown surfaces.
 *
 * - Chat flow: one `hoc` layer for the `mermaid` fence, registered in
 *   `conversation.chat.markdown.fence`.
 * - Right-sidebar Markdown preview: an extension-band document renderer
 *   (`md`, `markdown`) that wraps the shared `MarkdownText` primitive in a
 *   `MarkdownDelegateProvider`, which is how a fence reaches this plugin there.
 *
 * The Mermaid runtime is a sibling chunk loaded on the first diagram.
 */
window.__ModuleLoader__.load({
  id: '@livebug/dsh-mermaid',
  factory(require) {
    const React = require('react')
    const {
      FenceCodeBlock,
      MarkdownDelegateProvider,
      MarkdownText,
    } = require('@deepseek-ai/dsh-client-ui-primitives')

    /** Client locale namespace owned by this plugin. */
    const NS = 'dsh-mermaid'
    /** Copy owned by this plugin, with English as the pre-locale fallback. */
    const DICTIONARIES = {
      en: {
        'fence.failed': 'Could not render this Mermaid diagram',
        'fence.rendering': 'Rendering diagram…',
        'fence.details': 'Details',
        'fence.source': 'Source',
        'viewer.label': 'Markdown + Mermaid',
        'code.copy': 'Copy',
        'code.copied': 'Copied',
        'codeBlock.title': 'Code block',
        'codeBlock.wrap': 'Wrap lines',
        'codeBlock.unwrap': 'Do not wrap lines',
        'footnotes': 'Footnotes',
      },
      zh: {
        'fence.failed': '无法渲染该 Mermaid 图表',
        'fence.rendering': '正在渲染图表…',
        'fence.details': '详情',
        'fence.source': '源码',
        'viewer.label': 'Markdown + Mermaid',
        'code.copy': '复制',
        'code.copied': '已复制',
        'codeBlock.title': '代码块',
        'codeBlock.wrap': '自动换行',
        'codeBlock.unwrap': '取消自动换行',
        'footnotes': '脚注',
      },
      ja: {
        'fence.failed': 'この Mermaid 図を描画できませんでした',
        'fence.rendering': '図を描画しています…',
        'fence.details': '詳細',
        'fence.source': 'ソース',
        'viewer.label': 'Markdown + Mermaid',
        'code.copy': 'コピー',
        'code.copied': 'コピーしました',
        'codeBlock.title': 'コードブロック',
        'codeBlock.wrap': '折り返す',
        'codeBlock.unwrap': '折り返さない',
        'footnotes': '脚注',
      },
    }

    /** Implementation id of this plugin's Markdown document renderer. */
    const MARKDOWN_PREVIEW_ID = '@livebug/dsh-mermaid/markdown-preview'

    /** Frame around one rendered diagram; tokens keep it part of the host theme. */
    const FRAME_STYLE = {
      padding: '8px',
      border: '0.5px solid var(--dsw-alias-border-l1, rgba(127, 127, 127, 0.28))',
      borderRadius: 'var(--dsw-radius-md, 8px)',
      background: 'var(--dsw-alias-bg-layer-1, rgba(127, 127, 127, 0.06))',
      overflow: 'auto',
      maxWidth: '100%',
      boxSizing: 'border-box',
    }
    /** Diagrams keep their natural width, so a wide one scrolls instead of shrinking. */
    const DIAGRAM_STYLE = { display: 'block' }
    /** Note under a diagram that is still rendering, or that failed. */
    const NOTE_STYLE = {
      margin: '4px 0 0',
      fontSize: 'var(--dsh-content-font-size-secondary, 13px)',
      lineHeight: '1.4',
      color: 'var(--dsw-alias-label-secondary, #8a8a8a)',
    }
    /** Disclosure holding the original fence or a parse failure. */
    const DISCLOSURE_STYLE = {
      margin: '6px 0 0',
      fontSize: 'var(--dsh-content-font-size-secondary, 13px)',
      color: 'var(--dsw-alias-label-secondary, #8a8a8a)',
    }
    /** Summary row of a disclosure. */
    const SUMMARY_STYLE = { cursor: 'pointer' }
    /** Raw Mermaid failure text, wrapped so it never widens the transcript. */
    const ERROR_STYLE = {
      margin: '6px 0 0',
      whiteSpace: 'pre-wrap',
      overflowWrap: 'anywhere',
      fontFamily: 'var(--dsh-font-family-code, ui-monospace, monospace)',
      fontSize: 'var(--dsh-code-font-size, 11px)',
      color: 'var(--dsw-alias-label-secondary, #8a8a8a)',
    }
    /** Markdown document body: the owner supplies scrolling, this block owns padding. */
    const DOCUMENT_STYLE = {
      minWidth: 0,
      padding: '10px 12px',
      whiteSpace: 'normal',
    }
    /** Leading YAML frontmatter, shown verbatim above the body. */
    const FRONTMATTER_STYLE = {
      margin: '0 0 16px',
      padding: '10px 12px',
      border: '0.5px solid var(--dsw-alias-border-l2, rgba(127, 127, 127, 0.3))',
      borderRadius: 'var(--dsw-radius-md, 8px)',
      background: 'var(--dsw-alias-bg-layer-1, rgba(127, 127, 127, 0.06))',
      fontFamily: 'var(--dsh-font-family-code, ui-monospace, monospace)',
      fontSize: 'var(--dsh-code-font-size, 11px)',
      color: 'var(--dsw-alias-label-primary, inherit)',
      whiteSpace: 'pre-wrap',
      overflowWrap: 'anywhere',
    }
    /** Last-resort plain text if the Markdown renderer itself throws. */
    const BROKEN_STYLE = {
      ...DOCUMENT_STYLE,
      fontFamily: 'var(--dsh-font-family-code, ui-monospace, monospace)',
      fontSize: 'var(--dsh-code-font-size, 11px)',
      whiteSpace: 'pre-wrap',
      overflowWrap: 'anywhere',
    }
    /** Diagram configs that must keep their natural width inside the scroll frame. */
    const NATURAL_WIDTH = [
      'flowchart', 'swimlane', 'sequence', 'gantt', 'journey', 'timeline', 'class', 'state',
      'er', 'pie', 'quadrantChart', 'mindmap', 'requirement', 'architecture',
      'xyChart', 'ishikawa', 'kanban', 'gitGraph', 'c4', 'sankey', 'block', 'packet',
      'treeView', 'eventmodeling', 'radar', 'venn', 'cynefin', 'railroad',
    ]
    /** Compact text size for every diagram, in px. */
    const COMPACT_FONT_SIZE = 13
    /**
     * Tighter spacing than Mermaid's defaults, so a diagram reads as one block
     * among the surrounding prose instead of a poster. Every value here is a
     * documented per-diagram config field; tune them freely.
     */
    const COMPACT = {
      flowchart: { nodeSpacing: 26, rankSpacing: 30, padding: 8, diagramPadding: 4 },
      class: { nodeSpacing: 26, rankSpacing: 30, padding: 8, diagramPadding: 4 },
      state: { nodeSpacing: 26, rankSpacing: 30, padding: 8 },
      er: { nodeSpacing: 18, rankSpacing: 26, diagramPadding: 4 },
      sequence: { diagramMarginX: 12, diagramMarginY: 6, actorMargin: 30, boxMargin: 6, messageMargin: 22 },
      journey: { diagramMarginX: 12, diagramMarginY: 6, boxMargin: 6, messageMargin: 22 },
      timeline: { diagramMarginX: 12, diagramMarginY: 6, padding: 6, boxMargin: 6, messageMargin: 22 },
      c4: { diagramMarginX: 12, diagramMarginY: 6, boxMargin: 6 },
      ishikawa: { diagramPadding: 4 },
      gitGraph: { diagramPadding: 4 },
      architecture: { padding: 6 },
      mindmap: { padding: 6 },
      kanban: { padding: 6 },
      block: { padding: 6 },
      eventmodeling: { padding: 6 },
      venn: { padding: 6 },
      wardley: { padding: 6 },
      cynefin: { padding: 6 },
      railroad: { padding: 6 },
    }
    /** Leading YAML frontmatter block; only on the first line, closed by `---` or `...`. */
    const FRONTMATTER = /^\uFEFF?---[ \t]*\r?\n(?:([\s\S]*?)\r?\n)??(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/u

    /**
     * Rotate subgraph hues so a flowchart with several clusters reads as a
     * coloured map instead of one flat panel. Only `.cluster` rectangles are
     * touched, so a node's own `classDef`/`style` keeps working.
     * @param dark - palette to rotate within.
     * @returns stylesheet text for Mermaid's `themeCSS`.
     */
    function clusterThemeCSS(dark) {
      const pairs = dark
        ? [['#141e2c', '#2c436b'], ['#152a24', '#2f6b58'], ['#2b2114', '#7a5a2a'], ['#221a33', '#5b4a86']]
        : [['#f2f7ff', '#b6cdf0'], ['#eefaf5', '#9fd6c4'], ['#fff7e8', '#e5c48a'], ['#f7f1ff', '#c8b6ea']]
      return pairs
        .map(([fill, stroke], index) => `.cluster:nth-of-type(4n+${index + 1}) rect { fill: ${fill} !important; stroke: ${stroke} !important; }`)
        .join('\n')
    }
    /**
     * Richer diagram colours than the stock themes, which stay muted pastels.
     * `mainBkg`/`nodeBorder` are set explicitly because the default theme computes
     * them before user variables apply. Per-diagram `classDef`/`style` still wins,
     * so an author can recolour any node.
     */
    const PALETTES = {
      light: {
        background: '#ffffff',
        primaryColor: '#dbe7ff',
        secondaryColor: '#d9f3e9',
        tertiaryColor: '#ffe9cd',
        mainBkg: '#dbe7ff',
        secondBkg: '#d9f3e9',
        border1: '#4171d6',
        border2: '#d9944a',
        nodeBorder: '#4171d6',
        textColor: '#16233d',
        primaryTextColor: '#16233d',
        secondaryTextColor: '#123a2e',
        tertiaryTextColor: '#4a2a10',
        nodeTextColor: '#16233d',
        lineColor: '#5f7397',
        arrowheadColor: '#5f7397',
        clusterBkg: '#f2f7ff',
        clusterBorder: '#b6cdf0',
        edgeLabelBackground: '#ffffff',
        titleColor: '#16233d',
        actorBkg: '#e4edff',
        actorBorder: '#4171d6',
        actorTextColor: '#16233d',
        actorLineColor: '#9fb2cf',
        signalColor: '#5f7397',
        signalTextColor: '#16233d',
        labelBoxBkgColor: '#fff2d9',
        labelBoxBorderColor: '#d9944a',
        labelTextColor: '#4a2a10',
        loopTextColor: '#16233d',
        noteBkgColor: '#fff6e0',
        noteBorderColor: '#d9a44a',
        noteTextColor: '#4a2a10',
        activationBkgColor: '#e4edff',
        activationBorderColor: '#4171d6',
        sequenceNumberColor: '#16233d',
        pie1: '#5b8def',
        pie2: '#3fc79a',
        pie3: '#f5a623',
        pie4: '#a78bfa',
        pie5: '#f0647f',
        pie6: '#38bdf8',
        pie7: '#84cc16',
        pie8: '#fb923c',
        git0: '#5b8def',
        git1: '#3fc79a',
        git2: '#f5a623',
        git3: '#a78bfa',
        git4: '#f0647f',
      },
      dark: {
        background: '#0f1621',
        primaryColor: '#1e2f4d',
        secondaryColor: '#123a30',
        tertiaryColor: '#3a2a14',
        mainBkg: '#1e2f4d',
        secondBkg: '#123a30',
        border1: '#6d9bff',
        border2: '#e0a458',
        nodeBorder: '#6d9bff',
        textColor: '#e6ecf7',
        primaryTextColor: '#e6ecf7',
        secondaryTextColor: '#cdeee2',
        tertiaryTextColor: '#ffe3bf',
        nodeTextColor: '#e6ecf7',
        lineColor: '#8fa6cf',
        arrowheadColor: '#8fa6cf',
        clusterBkg: '#141e2c',
        clusterBorder: '#2c436b',
        edgeLabelBackground: '#0f1621',
        titleColor: '#e6ecf7',
        actorBkg: '#1a2a45',
        actorBorder: '#6d9bff',
        actorTextColor: '#e6ecf7',
        actorLineColor: '#3a4f72',
        signalColor: '#8fa6cf',
        signalTextColor: '#e6ecf7',
        labelBoxBkgColor: '#33260f',
        labelBoxBorderColor: '#e0a458',
        labelTextColor: '#ffe3bf',
        loopTextColor: '#e6ecf7',
        noteBkgColor: '#33260f',
        noteBorderColor: '#e0a458',
        noteTextColor: '#ffe3bf',
        activationBkgColor: '#1a2a45',
        activationBorderColor: '#6d9bff',
        sequenceNumberColor: '#e6ecf7',
        pie1: '#7aa8ff',
        pie2: '#5fe0b4',
        pie3: '#ffc46b',
        pie4: '#c4a6ff',
        pie5: '#ff8fa3',
        pie6: '#6fd9f5',
        pie7: '#a8e05f',
        pie8: '#ffb27a',
        git0: '#7aa8ff',
        git1: '#5fe0b4',
        git2: '#ffc46b',
        git3: '#c4a6ff',
        git4: '#ff8fa3',
      },
    }
    /** Cached diagrams, so scrolling a remounted surface re-renders nothing. */
    const CACHE_LIMIT = 64
    const renderCache = new Map()

    /** Render counter keeping Mermaid element ids unique across diagrams. */
    let sequence = 0
    /** Shared in-flight load of the vendored Mermaid chunk. */
    let mermaidPromise
    /** Palette of the last `initialize`, so a raced render is never cached. */
    let appliedTheme
    /** Diagram configs proven to support `useMaxWidth`, derived once per runtime. */
    let naturalWidthConfig

    /**
     * Allocate one Mermaid element id.
     * @returns the id.
     */
    function nextId() {
      return `dsh-mermaid-${++sequence}`
    }

    /**
     * Read the palette the theme presenter projected onto the document.
     * @returns true while the dark palette is active.
     */
    function isDark() {
      return typeof document !== 'undefined' && document.body.hasAttribute('data-ds-dark-theme')
    }

    /**
     * Key one rendered diagram by its palette and exact source.
     * @param dark - whether the dark palette applied.
     * @param source - the fence body.
     * @returns the cache key.
     */
    function cacheKeyOf(dark, source) {
      return `${dark ? 'dark' : 'light'}\u0000${source}`
    }

    /**
     * Load the vendored Mermaid bundle once; a failed load is retried by the
     * next diagram instead of failing every diagram on the page.
     * @returns the Mermaid API object.
     */
    function loadMermaid() {
      if (mermaidPromise === undefined) {
        mermaidPromise = require.async('./client.mermaid.js').then(
          module => module.mermaid,
          (error) => {
            mermaidPromise = undefined
            throw error
          },
        )
      }
      return mermaidPromise
    }

    /**
     * Remove the temporary nodes Mermaid leaves behind when a render throws.
     * @param id - the element id passed to `mermaid.render`.
     */
    function removeRenderArtifacts(id) {
      for (const candidate of [id, `d${id}`]) {
        const element = document.getElementById(candidate)
        if (element !== null) element.remove()
      }
    }

    /**
     * Remember one rendered diagram, evicting the oldest entry past the limit.
     * @param key - the diagram source and palette.
     * @param entry - the SVG markup plus the element id it scopes its styles with.
     */
    function remember(key, entry) {
      if (renderCache.size >= CACHE_LIMIT) {
        const oldest = renderCache.keys().next().value
        if (oldest !== undefined) renderCache.delete(oldest)
      }
      renderCache.set(key, entry)
    }

    /**
     * Move a cached diagram onto a fresh element id, so reusing it never
     * duplicates ids in the document.
     * @param entry - the cached SVG and the id it was rendered with.
     * @returns the SVG markup scoped to a new id.
     */
    function reidentify(entry) {
      const id = nextId()
      return entry.svg.split(entry.id).join(id)
    }

    /**
     * Build the per-diagram config that keeps diagrams at their natural width,
     * so a wide one scrolls inside its frame instead of shrinking to unreadable
     * text. Supports both a curated list and whatever the loaded runtime reports.
     * @param mermaid - the loaded Mermaid API.
     * @returns the diagram config entries to merge into `initialize`.
     */
    function naturalWidthOf(mermaid) {
      if (naturalWidthConfig !== undefined) return naturalWidthConfig
      const names = new Set(NATURAL_WIDTH)
      const api = typeof mermaid.getConfig === 'function'
        ? mermaid
        : typeof mermaid.mermaidAPI?.getConfig === 'function' ? mermaid.mermaidAPI : undefined
      if (api !== undefined) {
        try {
          for (const [name, value] of Object.entries(api.getConfig())) {
            if (value !== null && typeof value === 'object' && 'useMaxWidth' in value) names.add(name)
          }
        } catch {
          // Keep the curated list when the runtime exposes no readable config.
        }
      }
      naturalWidthConfig = Object.fromEntries([...names].map(name => [name, { useMaxWidth: false }]))
      return naturalWidthConfig
    }

    /**
     * Merge natural width and compact spacing into one per-diagram config.
     * @param mermaid - the loaded Mermaid API.
     * @returns the diagram config entries to spread into `initialize`.
     */
    function diagramConfigOf(mermaid) {
      const merged = {}
      for (const [name, entry] of Object.entries(naturalWidthOf(mermaid))) merged[name] = { ...entry }
      for (const [name, entry] of Object.entries(COMPACT)) merged[name] = { ...(merged[name] ?? {}), ...entry }
      return merged
    }

    /**
     * Translate one key, falling back to the English dictionary before the
     * locale seat reaches this layer.
     * @param t - the injected translate seat, when present.
     * @param key - the dictionary key.
     * @param params - named placeholders.
     * @returns the resolved copy.
     */
    function copy(t, key, params) {
      if (typeof t === 'function') return t(key, params)
      const template = DICTIONARIES.en[key] ?? key
      if (params === undefined) return template
      return template.replace(/\{(\w+)\}/g, (match, name) => (name in params ? String(params[name]) : match))
    }

    /**
     * Assemble the primitive Markdown label bundle for this plugin's copy.
     * @param t - the injected translate seat.
     * @returns labels for markdown code blocks and footnotes.
     */
    function markdownLabels(t) {
      return {
        code: {
          copyLabel: copy(t, 'code.copy'),
          copiedLabel: copy(t, 'code.copied'),
          toolbarLabels: {
            codeLabel: copy(t, 'codeBlock.title'),
            wrapLabel: copy(t, 'codeBlock.wrap'),
            unwrapLabel: copy(t, 'codeBlock.unwrap'),
          },
        },
        footnotes: copy(t, 'footnotes'),
      }
    }

    /**
     * Split a leading YAML frontmatter block from Markdown text.
     * @param text - Markdown source; an unterminated block is not frontmatter.
     * @returns frontmatter source and the remaining body, or undefined.
     */
    function splitFrontmatter(text) {
      const match = FRONTMATTER.exec(text)
      if (match === null) return undefined
      return { source: match[1] ?? '', body: text.slice(match[0].length) }
    }

    /**
     * Whether a path is absolute in either spelling the Host accepts.
     * @param path - path to classify.
     * @returns true for POSIX, Windows drive, or UNC paths.
     */
    function isAbsolutePath(path) {
      return path.startsWith('/') || /^[A-Za-z]:[/\\]/.test(path) || path.startsWith('\\\\')
    }

    /**
     * Directory prefix of a path using either separator, with its trailing separator.
     * @param path - file path.
     * @returns the directory prefix, possibly empty.
     */
    function directoryOf(path) {
      const trimmed = path.replace(/[/\\]+$/, '')
      const cut = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\')) + 1
      return trimmed.slice(0, cut)
    }

    /**
     * Address an absolute file path through the authenticated file route.
     * @param base - application base URI, including any deployment prefix.
     * @param path - absolute native file path.
     * @returns the file URL, or undefined for unsupported transports and paths.
     */
    function fileMediaUrl(base, path) {
      if ((!/^https?:/u.test(base) && !base.startsWith('dsh-app://app/')) || !isAbsolutePath(path)
        || /^[/\\]{2}/u.test(path) || /[\u0000-\u001f\u007f]/u.test(path)) return undefined
      try {
        return new URL(`api/file?path=${encodeURIComponent(path)}`, base).href
      } catch {
        return undefined
      }
    }

    /**
     * Resolve one authored Markdown image destination beside the previewed file.
     * @param base - document base URI.
     * @param documentPath - absolute source path reported by the Host, when known.
     * @param destination - authored image URL; query and fragment are not filename parts.
     * @returns a file URL, or undefined for unsupported or malformed destinations.
     */
    function markdownImageUrl(base, documentPath, destination) {
      const suffix = destination.search(/[?#]/u)
      let path
      try {
        path = decodeURIComponent(suffix === -1 ? destination : destination.slice(0, suffix))
      } catch {
        return undefined
      }
      if (path.length === 0) return undefined
      const windowsDrive = /^[a-z]:[/\\]/iu.test(path)
      if (!windowsDrive && /^[a-z][a-z\d+.-]*:/iu.test(path)) return undefined
      if (!isAbsolutePath(path)) {
        if (documentPath === undefined) return undefined
        path = directoryOf(documentPath) + path
      }
      return fileMediaUrl(base, path)
    }

    /**
     * Render one fence as a diagram, deferring to the caller's code block until
     * it succeeds.
     * @param props - fence source, streaming state, the layer's code block, and the translate seat.
     * @returns the diagram with its source, the code block, or the code block with a failure note.
     */
    function MermaidFence({ code, streaming, fallback, t }) {
      const [dark, setDark] = React.useState(() => isDark())
      const [result, setResult] = React.useState(() => {
        const source = streaming ? '' : code.replace(/\s+$/u, '')
        const cached = source === '' ? undefined : renderCache.get(cacheKeyOf(isDark(), source))
        return cached === undefined
          ? { status: 'idle' }
          : { status: 'ready', source, svg: reidentify(cached) }
      })

      React.useEffect(() => {
        if (typeof MutationObserver === 'undefined') return undefined
        const observer = new MutationObserver(() => setDark(isDark()))
        observer.observe(document.body, { attributes: true, attributeFilter: ['data-ds-dark-theme'] })
        return () => observer.disconnect()
      }, [])

      React.useEffect(() => {
        const source = streaming ? '' : code.replace(/\s+$/u, '')
        if (source === '') {
          setResult({ status: 'idle' })
          return undefined
        }
        const key = cacheKeyOf(dark, source)
        const cached = renderCache.get(key)
        if (cached !== undefined) {
          setResult({ status: 'ready', source, svg: reidentify(cached) })
          return undefined
        }
        let cancelled = false
        // Render under a scratch id, then publish a copy under its own id: the
        // cleanup below must never delete the diagram that is already on screen.
        const renderId = nextId()
        const displayId = nextId()
        // Keep the current diagram while only the palette changes, so switching
        // light/dark never flashes the fence source back.
        setResult(previous => (previous.status === 'ready' && previous.source === source
          ? previous
          : { status: 'pending' }))
        loadMermaid()
          .then(async (mermaid) => {
            appliedTheme = dark
            mermaid.initialize({
              startOnLoad: false,
              securityLevel: 'strict',
              theme: dark ? 'dark' : 'default',
              fontSize: COMPACT_FONT_SIZE,
              themeVariables: {
                ...(dark ? PALETTES.dark : PALETTES.light),
                fontSize: `${COMPACT_FONT_SIZE}px`,
              },
              themeCSS: clusterThemeCSS(dark),
              fontFamily: window.getComputedStyle(document.body).fontFamily || 'sans-serif',
              ...diagramConfigOf(mermaid),
            })
            const rendered = await mermaid.render(renderId, source)
            return { svg: rendered.svg.split(renderId).join(displayId), themedAs: dark }
          })
          .then(({ svg, themedAs }) => {
            if (cancelled) {
              removeRenderArtifacts(renderId)
              return
            }
            if (appliedTheme === themedAs) remember(key, { svg, id: displayId })
            setResult({ status: 'ready', source, svg })
          }, (error) => {
            removeRenderArtifacts(renderId)
            if (cancelled) return
            setResult({ status: 'failed', message: error instanceof Error ? error.message : String(error) })
          })
        return () => {
          cancelled = true
          removeRenderArtifacts(renderId)
        }
      }, [code, streaming, dark])

      if (result.status === 'ready') {
        return React.createElement('div', null,
          React.createElement('figure', { style: FRAME_STYLE },
            React.createElement('div', {
              style: DIAGRAM_STYLE,
              dangerouslySetInnerHTML: { __html: result.svg },
            })),
          React.createElement('details', { style: DISCLOSURE_STYLE },
            React.createElement('summary', { style: SUMMARY_STYLE }, copy(t, 'fence.source')),
            fallback))
      }
      if (result.status === 'failed') {
        const raw = result.message.length > 1200 ? `${result.message.slice(0, 1200)}…` : result.message
        return React.createElement('div', null,
          fallback,
          React.createElement('p', { style: NOTE_STYLE }, copy(t, 'fence.failed')),
          React.createElement('details', { style: DISCLOSURE_STYLE },
            React.createElement('summary', { style: SUMMARY_STYLE }, copy(t, 'fence.details')),
            React.createElement('pre', { style: ERROR_STYLE }, raw)))
      }
      if (result.status === 'pending') {
        return React.createElement('div', null,
          fallback,
          React.createElement('p', { style: NOTE_STYLE }, copy(t, 'fence.rendering')))
      }
      return fallback
    }

    /**
     * Chat-flow layer: the host supplies its own code block as the fallback.
     * @param props - `hoc` fence props and the translate seat.
     * @returns the fence layer.
     */
    function ChatFenceLayer({ code, streaming, children, t }) {
      return React.createElement(MermaidFence, { code, streaming, fallback: children, t })
    }

    /** Keep a broken Markdown render from blanking the preview. */
    class MarkdownBoundary extends React.Component {
      /** @param props - the raw text and the children to protect. */
      constructor(props) {
        super(props)
        this.state = { failed: false }
      }

      /**
       * Show the plain-text fallback after a render failure.
       * @returns the next state.
       */
      static getDerivedStateFromError() {
        return { failed: true }
      }

      /**
       * @returns the protected children, or the raw text when they failed.
       */
      render() {
        if (this.state.failed) {
          return React.createElement('pre', { style: BROKEN_STYLE }, this.props.text)
        }
        return this.props.children
      }
    }

    /**
     * Markdown document body with Mermaid fences; replaces the builtin Markdown
     * viewer at the extension band so the Chat flow and the sidebar agree.
     * @param props - standard document body inputs and the translate seat.
     * @returns the rendered document.
     */
    function MarkdownPreview({ content, resourceAddress, useResource, t }) {
      const resource = useResource(resourceAddress)
      const absolutePath = resource?.value?.absolutePath
      const text = content.kind === 'text' ? content.text : ''
      const split = React.useMemo(() => splitFrontmatter(text), [text])
      const labels = React.useMemo(() => markdownLabels(t), [t])
      const codeLabels = labels.code
      const pathImages = React.useMemo(() => ({
        resolve: value => markdownImageUrl(document.baseURI, absolutePath, value),
      }), [absolutePath])
      // The provider sees every fence, not one dispatch key: only `mermaid`
      // reaches Mermaid, everything else keeps Mermaid's own code block.
      const renderCode = React.useCallback(fence => {
        const codeBlock = React.createElement(FenceCodeBlock, {
          lang: fence.lang,
          code: fence.code,
          streaming: fence.streaming,
          labels: codeLabels,
        })
        if (fence.lang !== 'mermaid') return codeBlock
        return React.createElement(MermaidFence, {
          code: fence.code,
          streaming: fence.streaming,
          fallback: codeBlock,
          t,
        })
      }, [codeLabels, t])
      if (content.kind !== 'text') return null
      return React.createElement(MarkdownBoundary, { text },
        React.createElement('div', { style: DOCUMENT_STYLE, 'data-document-markdown': '' },
          split === undefined ? null : React.createElement('pre', {
            style: FRONTMATTER_STYLE,
            'data-document-frontmatter': '',
          }, split.source),
          React.createElement(MarkdownDelegateProvider, { renderCode },
            React.createElement(MarkdownText, {
              text: split?.body ?? text,
              streaming: !content.eof,
              labels,
              pathImages,
            }))))
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, DICTIONARIES), 'dsh-mermaid: dictionary')
        const t = ctx.locale.bind(NS)
        ctx.slots.inject('conversation.chat.markdown.fence', () => ctx.slots.register({
          name: 'conversation.chat.markdown.fence',
          key: 'mermaid',
          id: '@livebug/dsh-mermaid/fence/mermaid',
          locale: NS,
          order: 100,
        }, ChatFenceLayer))
        // The sidebar preview is an optional neighbour: wait for its service so a
        // late activation order still gets the extension-band document viewer.
        ctx.inject(['documentPreviews'], (scoped) => {
          scoped.effect(() => {
            try {
              return scoped.documentPreviews.register({
                id: MARKDOWN_PREVIEW_ID,
                extensions: ['md', 'markdown'],
                priority: 'extension',
                title: () => t('viewer.label'),
                loading: 'text-pages',
                wrap: false,
              })
            } catch (error) {
              // A duplicate viewer must not take the Chat layer down with it.
              console.warn('dsh-mermaid: Markdown viewer not registered:', error)
              return () => {}
            }
          }, 'dsh-mermaid: markdown document viewer')
          scoped.slots.inject('sidebar.right.tab.document', () => scoped.slots.register({
            name: 'sidebar.right.tab.document',
            key: MARKDOWN_PREVIEW_ID,
            locale: NS,
          }, MarkdownPreview))
        })
      },
    }
  },
})
