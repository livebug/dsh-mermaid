/**
 * Mermaid fence layer for the Chat flow: a `mermaid` fence becomes a diagram
 * once its message settles, and stays a plain code block while the message
 * streams, before the vendored Mermaid bundle arrives, or when rendering fails.
 * The bundle itself is a sibling chunk loaded on the first diagram.
 */
window.__ModuleLoader__.load({
  id: '@livebug/dsh-mermaid',
  factory(require) {
    const React = require('react')

    /** Client locale namespace owned by this plugin. */
    const NS = 'dsh-mermaid'
    /** Copy owned by this layer, with English as the pre-locale fallback. */
    const DICTIONARIES = {
      en: {
        'fence.failed': 'Could not render this Mermaid diagram',
        'fence.rendering': 'Rendering diagram…',
        'fence.details': 'Details',
        'fence.source': 'Source',
      },
      zh: {
        'fence.failed': '无法渲染该 Mermaid 图表',
        'fence.rendering': '正在渲染图表…',
        'fence.details': '详情',
        'fence.source': '源码',
      },
      ja: {
        'fence.failed': 'この Mermaid 図を描画できませんでした',
        'fence.rendering': '図を描画しています…',
        'fence.details': '詳細',
        'fence.source': 'ソース',
      },
    }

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
    /** Cached diagrams, so scrolling a remounted transcript re-renders nothing. */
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
     * Render one fence as a diagram, deferring to the code block until it succeeds.
     * @param props - the fence source, its streaming state, the code block, and the translate seat.
     * @returns the diagram with its source, the code block, or the code block with a failure note.
     */
    function MermaidFence({ code, streaming, children, t }) {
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
              themeVariables: { fontSize: `${COMPACT_FONT_SIZE}px` },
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
            children))
      }
      if (result.status === 'failed') {
        const raw = result.message.length > 1200 ? `${result.message.slice(0, 1200)}…` : result.message
        return React.createElement('div', null,
          children,
          React.createElement('p', { style: NOTE_STYLE }, copy(t, 'fence.failed')),
          React.createElement('details', { style: DISCLOSURE_STYLE },
            React.createElement('summary', { style: SUMMARY_STYLE }, copy(t, 'fence.details')),
            React.createElement('pre', { style: ERROR_STYLE }, raw)))
      }
      if (result.status === 'pending') {
        return React.createElement('div', null,
          children,
          React.createElement('p', { style: NOTE_STYLE }, copy(t, 'fence.rendering')))
      }
      return children
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, DICTIONARIES), 'dsh-mermaid: dictionary')
        ctx.slots.inject('conversation.chat.markdown.fence', () => ctx.slots.register({
          name: 'conversation.chat.markdown.fence',
          key: 'mermaid',
          id: '@livebug/dsh-mermaid/fence/mermaid',
          locale: NS,
          order: 100,
        }, MermaidFence))
      },
    }
  },
})
