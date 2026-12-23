window.__ModuleLoader__.load({
  id: 'dsh-notepad-ctrlf',
  factory(require) {
    const React = require('react')
    const { useCallback, useEffect, useRef, useState } = React
    const h = React.createElement

    const NS = 'notepad-ctrlf'
    const MAX_HISTORY_PAGES = 100
    const MAX_HISTORY_EVENTS = 3000
    const MAX_MATCHES = 50000

    const DICT = {
      en: {
        label: 'Find in conversation',
        placeholder: 'Find in conversation',
        previous: 'Previous match',
        next: 'Next match',
        close: 'Close find',
        matchCase: 'Match case',
        wholeWord: 'Whole word',
        wrap: 'Wrap around',
        pressEnter: 'Press Enter to search.',
        loading: 'Loading full history…',
        partial: 'Could not load all history; searching loaded content.',
        tooLarge: 'History is too long; searching loaded content.',
        noChat: 'The Chat view is not active.',
      },
      zh: {
        label: '在对话中查找',
        placeholder: '在对话中查找',
        previous: '上一个匹配',
        next: '下一个匹配',
        close: '关闭查找',
        matchCase: '区分大小写',
        wholeWord: '全词匹配',
        wrap: '回绕',
        pressEnter: '按回车开始查找。',
        loading: '正在加载完整历史…',
        partial: '未能加载完整历史，正在已加载内容中查找。',
        tooLarge: '历史过长，正在已加载内容中查找。',
        noChat: '当前不在 Chat 视图。',
      },
    }

    const BLOCK_TAGS = new Set([
      'ADDRESS', 'ARTICLE', 'ASIDE', 'BLOCKQUOTE', 'DD', 'DETAILS', 'DIV', 'DL', 'DT',
      'FIELDSET', 'FIGCAPTION', 'FIGURE', 'FOOTER', 'FORM', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
      'HEADER', 'HR', 'LI', 'MAIN', 'NAV', 'OL', 'P', 'PRE', 'SECTION', 'SUMMARY', 'TABLE',
      'TBODY', 'TD', 'TFOOT', 'TH', 'THEAD', 'TR', 'UL',
    ])

    const SKIP_TEXT_ANCESTORS = [
      'script', 'style', 'noscript', 'textarea', 'input', 'select', 'option', 'button',
      '[role="button"]', '[aria-hidden="true"]:not(.katex-html)', '[contenteditable="true"]', '[data-chat-history]',
      '[hidden]', '[data-turn-process-hidden]', '[data-chat-group-part="reasoning"]', '[data-variant="think"]',
      '.katex-mathml', '.sr-only', '[class*="visuallyHidden"]', '[data-text-interaction-exclude]', '[inert]',
      'details:not([open]) > :not(summary)', '[data-chat-flow-kind="system-prompt"]',
    ].join(', ')

    const CSS = `
.dsh-notepad-ctrlf-card {
  box-sizing: border-box;
  margin: 0 0 6px;
  padding: 4px 6px;
  border: 1px solid var(--dsw-alias-border-l1, color-mix(in srgb, currentColor 18%, transparent));
  border-radius: 8px;
  background: var(--dsw-alias-card-fill, color-mix(in srgb, currentColor 4%, transparent));
  color: var(--dsw-alias-label-primary, inherit);
  font: inherit;
}
.dsh-notepad-ctrlf-row {
  display: flex;
  align-items: center;
  gap: 4px;
}
.dsh-notepad-ctrlf-input {
  flex: 1 1 auto;
  min-width: 0;
  padding: 3px 4px;
  border: 0;
  border-radius: 4px;
  outline: none;
  background: transparent;
  color: inherit;
  font: inherit;
}
.dsh-notepad-ctrlf-input:focus-visible {
  outline: 2px solid var(--dsw-focus-ring-color, currentColor);
  outline-offset: 1px;
}
.dsh-notepad-ctrlf-count {
  flex: none;
  min-width: 3.5em;
  text-align: right;
  color: var(--dsw-alias-label-secondary, currentColor);
  font-size: 0.9em;
  font-variant-numeric: tabular-nums;
  opacity: 0.8;
}
.dsh-notepad-ctrlf-button {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: inherit;
  font: inherit;
  line-height: 1;
  cursor: pointer;
}
.dsh-notepad-ctrlf-button:hover:not(:disabled) {
  background: var(--dsw-alias-card-fill-hover, color-mix(in srgb, currentColor 10%, transparent));
}
.dsh-notepad-ctrlf-button[aria-pressed="true"] {
  background: var(--dsw-alias-card-fill-hover, color-mix(in srgb, currentColor 14%, transparent));
  box-shadow: inset 0 0 0 1px var(--dsw-alias-border-l1, color-mix(in srgb, currentColor 22%, transparent));
}
.dsh-notepad-ctrlf-button:focus-visible {
  outline: 2px solid var(--dsw-focus-ring-color, currentColor);
  outline-offset: 1px;
}
.dsh-notepad-ctrlf-button:disabled {
  opacity: 0.35;
  cursor: default;
}
.dsh-notepad-ctrlf-status {
  margin-top: 2px;
  color: var(--dsw-alias-label-secondary, currentColor);
  font-size: 0.85em;
  opacity: 0.8;
}
`

    function nextFrame() {
      return new Promise(resolve => {
        if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => resolve())
        else setTimeout(resolve, 0)
      })
    }

    async function settleFrames(count) {
      for (let index = 0; index < count; index += 1) await nextFrame()
      await new Promise(resolve => setTimeout(resolve, 0))
    }

    function wait(ms) {
      return new Promise(resolve => setTimeout(resolve, ms))
    }

    function clearSelection() {
      const selection = window.getSelection()
      if (selection !== null) selection.removeAllRanges()
    }

    function visibleRoots() {
      const roots = []
      for (const root of document.querySelectorAll('[data-conversation-content]')) {
        if (root.getClientRects().length > 0) roots.push(root)
      }
      return roots
    }

    function activeConversationRoot() {
      const active = document.activeElement
      if (active !== null && active.nodeType === 1) {
        const direct = active.closest('[data-conversation-content]')
        if (direct !== null) return direct
        const phase = active.closest('[data-phase]')
        if (phase !== null) {
          const content = phase.querySelector('[data-conversation-content]')
          if (content !== null) return content
        }
        if (active !== document.body && active !== document.documentElement) return null
      }
      let best = null
      let bestArea = -1
      for (const root of visibleRoots()) {
        if (root.querySelector('[data-chat-flow]') === null) continue
        const rect = root.getBoundingClientRect()
        const area = rect.width * rect.height
        if (area > bestArea) {
          best = root
          bestArea = area
        }
      }
      return best
    }

    function conversationRootFor(anchor, sessionId) {
      if (anchor !== null && anchor.closest) {
        const direct = anchor.closest('[data-conversation-content]')
        if (direct !== null && direct.getAttribute('data-conversation-session') === String(sessionId)) {
          return direct
        }
      }
      for (const root of visibleRoots()) {
        if (root.getAttribute('data-conversation-session') === String(sessionId)) return root
      }
      return null
    }

    function nearestBlock(element, flow) {
      let current = element
      while (current !== null && current !== flow) {
        if (current.nodeType === 1 && BLOCK_TAGS.has(current.tagName)) return current
        current = current.parentElement
      }
      return flow
    }

    function isSearchableText(node, flow) {
      const parent = node.parentElement
      if (parent === null) return false
      if (parent.closest(SKIP_TEXT_ANCESTORS) !== null) return false
      if (parent.closest('[data-chat-node-key], [data-chat-group-key], [data-submission-echo], [data-pending-steering]') === null) return false
      return true
    }

    function buildTextModel(flow) {
      const walker = document.createTreeWalker(flow, NodeFilter.SHOW_TEXT, null)
      const pieces = []
      let text = ''
      let previousBlock = null
      let node = walker.nextNode()
      while (node !== null) {
        if (isSearchableText(node, flow)) {
          const raw = node.nodeValue || ''
          if (raw.length > 0) {
            const block = nearestBlock(node.parentElement, flow)
            if (previousBlock !== null && block !== previousBlock) text += '\n'
            const start = text.length
            text += raw
            pieces.push({ node, start, end: text.length })
            previousBlock = block
          }
        }
        node = walker.nextNode()
      }
      return { text, pieces, flow }
    }

    function escapeRegExp(text) {
      return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    }

    function isAsciiWordChar(character) {
      return character !== undefined && /[A-Za-z0-9_]/.test(character)
    }

    function passesWholeWord(text, start, end, query) {
      if (isAsciiWordChar(query[0]) && start > 0 && isAsciiWordChar(text[start - 1])) return false
      if (isAsciiWordChar(query[query.length - 1]) && end < text.length && isAsciiWordChar(text[end])) return false
      return true
    }

    function findMatches(model, query, options) {
      if (query.length === 0) return { matches: [], capped: false }
      const flags = options && options.caseSensitive ? 'g' : 'gi'
      const wholeWord = options !== undefined && options.wholeWord === true
      const pattern = new RegExp(escapeRegExp(query), flags)
      const matches = []
      let found = pattern.exec(model.text)
      while (found !== null) {
        const start = found.index
        const end = start + found[0].length
        if (!wholeWord || passesWholeWord(model.text, start, end, query)) {
          if (matches.length >= MAX_MATCHES) return { matches, capped: true }
          matches.push({ start, end })
        }
        found = pattern.exec(model.text)
      }
      return { matches, capped: false }
    }

    function locate(pieces, offset) {
      let low = 0
      let high = pieces.length - 1
      while (low <= high) {
        const middle = (low + high) >> 1
        const piece = pieces[middle]
        if (offset < piece.start) high = middle - 1
        else if (offset >= piece.end) low = middle + 1
        else return { piece, offset: offset - piece.start }
      }
      return null
    }

    function rangeFor(model, match) {
      const start = locate(model.pieces, match.start)
      const end = locate(model.pieces, match.end - 1)
      if (start === null || end === null) return null
      try {
        const range = document.createRange()
        range.setStart(start.piece.node, start.offset)
        range.setEnd(end.piece.node, end.offset + 1)
        return range
      } catch {
        return null
      }
    }

    function scrollRangeIntoView(range, flow) {
      const start = range.startContainer.nodeType === 3
        ? range.startContainer.parentElement
        : range.startContainer
      if (start === null) return
      const outer = flow.closest('[data-conversation-scroll]')
      if (outer === null) {
        if (start.scrollIntoView) start.scrollIntoView({ block: 'center', inline: 'nearest' })
        return
      }
      const scrolls = (element, axis) => {
        const style = window.getComputedStyle(element)
        const overflow = axis === 'y' ? style.overflowY : style.overflowX
        return overflow === 'auto' || overflow === 'scroll' || overflow === 'overlay'
      }
      const scrollers = []
      let current = start
      while (current !== null) {
        if (current === outer) {
          if (scrolls(current, 'y') || scrolls(current, 'x')) scrollers.push(current)
          break
        }
        if (current !== flow) {
          const vertical = scrolls(current, 'y') && current.scrollHeight > current.clientHeight
          const horizontal = scrolls(current, 'x') && current.scrollWidth > current.clientWidth
          if (vertical || horizontal) scrollers.push(current)
        }
        current = current.parentElement
      }
      if (scrollers.length === 0) {
        if (start.scrollIntoView) start.scrollIntoView({ block: 'center', inline: 'nearest' })
        return
      }
      for (const scroller of scrollers) {
        const rects = range.getClientRects()
        const rect = rects.length > 0 ? rects[0] : range.getBoundingClientRect()
        if (rect.width + rect.height <= 0) continue
        const box = scroller.getBoundingClientRect()
        if (scrolls(scroller, 'y') && scroller.scrollHeight > scroller.clientHeight) {
          const delta = rect.top + rect.height / 2 - (box.top + scroller.clientHeight / 2)
          if (Math.abs(delta) > 0.5) scroller.scrollTop += delta
        }
        if (scrolls(scroller, 'x') && scroller.scrollWidth > scroller.clientWidth) {
          const delta = rect.left + rect.width / 2 - (box.left + scroller.clientWidth / 2)
          if (Math.abs(delta) > 0.5) scroller.scrollLeft += delta
        }
      }
    }

    async function applyRange(range, flow, scroll, isCurrent) {
      let element = range.startContainer.nodeType === 3
        ? range.startContainer.parentElement
        : range.startContainer
      const hidden = []
      while (element !== null && element !== flow) {
        if (element.nodeType === 1 && element.hasAttribute('hidden')) hidden.push(element)
        element = element.parentElement
      }
      for (const ancestor of hidden) {
        try {
          ancestor.dispatchEvent(new Event('beforematch'))
        } catch {
          // The host may remove the handler while the reveal is being dispatched.
        }
      }
      if (hidden.length > 0) {
        for (let attempt = 0; attempt < 8; attempt += 1) {
          await nextFrame()
          if (!range.startContainer.isConnected) return false
          const parent = range.startContainer.parentElement
          if (parent === null || parent.closest('[hidden]') === null) break
        }
      }
      if (!isCurrent()) return false
      if (!range.startContainer.isConnected) return false
      const selection = window.getSelection()
      if (selection === null) return false
      try {
        selection.removeAllRanges()
        selection.addRange(range)
      } catch {
        return false
      }
      if (scroll) {
        try {
          scrollRangeIntoView(range, flow)
        } catch {
          // A concurrent transcript update can invalidate the landing target.
        }
      }
      return true
    }

    function startsNearBottom(flow) {
      const scroller = flow.closest('[data-conversation-scroll]')
      if (scroller === null) return false
      return scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 80
    }

    function selectionMatchIndex(model, matches) {
      const selection = window.getSelection()
      if (selection === null || selection.rangeCount !== 1 || selection.isCollapsed) return -1
      const range = selection.getRangeAt(0)
      if (range.startContainer.nodeType !== 3 || range.endContainer.nodeType !== 3) return -1
      const startPiece = model.pieces.find(piece => piece.node === range.startContainer)
      const endPiece = model.pieces.find(piece => piece.node === range.endContainer)
      if (startPiece === undefined || endPiece === undefined) return -1
      const start = startPiece.start + range.startOffset
      const end = endPiece.start + range.endOffset
      return matches.findIndex(match => match.start === start && match.end === end)
    }

    function durableEventCount(binding) {
      let count = 0
      for (const entry of binding.eventSource.getSnapshot().entries) {
        if (entry.type === 'event') count += 1
      }
      return count
    }

    return {
      inject: ['slots', 'sessions', 'locale'],

      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, DICT), 'notepad-ctrlf: locale')

        function ChatFind(props) {
          const { sessionId, t, useSession } = props
          const tr = typeof t === 'function' ? t : key => DICT.en[key] || key
          const openState = useSession(snapshot => snapshot.openState)

          const anchorRef = useRef(null)
          const previousFocusRef = useRef(null)
          const panelRef = useRef(null)
          const inputRef = useRef(null)
          const matchesRef = useRef([])
          const modelRef = useRef(null)
          const currentRef = useRef(0)
          const selectSeqRef = useRef(0)
          const loadSeqRef = useRef(0)
          const openRef = useRef(false)
          const selectionActiveRef = useRef(false)
          const selectionResyncRef = useRef({ windowStart: 0, attempts: 0 })
          const composingRef = useRef(false)
          const compositionEndedAtRef = useRef(0)

          const [open, setOpen] = useState(false)
          const [query, setQuery] = useState('')
          const [submittedQuery, setSubmittedQuery] = useState('')
          const [caseSensitive, setCaseSensitive] = useState(false)
          const [wholeWord, setWholeWord] = useState(false)
          const [wrap, setWrap] = useState(true)
          const [total, setTotal] = useState(0)
          const [current, setCurrent] = useState(0)
          const [capped, setCapped] = useState(false)
          const [historyState, setHistoryState] = useState('idle')
          const [pagesLoaded, setPagesLoaded] = useState(0)
          const [noChat, setNoChat] = useState(false)
          const [focusTick, setFocusTick] = useState(0)

          const hasQuery = query.length > 0
          const hasSubmittedQuery = submittedQuery.length > 0

          const rootOf = useCallback(
            () => conversationRootFor(anchorRef.current, sessionId),
            [sessionId],
          )

          const openFind = useCallback(() => {
            const active = document.activeElement
            const inPanel = panelRef.current !== null && active instanceof Node && panelRef.current.contains(active)
            if (!inPanel) {
              previousFocusRef.current = active instanceof HTMLElement
                && active !== document.body && active !== document.documentElement
                ? active
                : null
            }
            openRef.current = true
            setOpen(true)
            setFocusTick(value => value + 1)
          }, [])

          const resetResults = useCallback(() => {
            selectSeqRef.current += 1
            matchesRef.current = []
            modelRef.current = null
            currentRef.current = 0
            setTotal(0)
            setCurrent(0)
            setCapped(false)
            setNoChat(false)
            selectionActiveRef.current = false
            clearSelection()
          }, [])

          const closeFind = useCallback(() => {
            const active = document.activeElement
            const restore = active instanceof HTMLElement && panelRef.current !== null && panelRef.current.contains(active)
              ? previousFocusRef.current
              : null
            previousFocusRef.current = null
            openRef.current = false
            composingRef.current = false
            compositionEndedAtRef.current = 0
            selectSeqRef.current += 1
            loadSeqRef.current += 1
            selectionActiveRef.current = false
            clearSelection()
            setOpen(false)
            if (restore instanceof HTMLElement && restore.isConnected) {
              setTimeout(() => {
                restore.focus({ preventScroll: true })
              }, 0)
            }
          }, [])

          const selectMatch = useCallback(async (index, options) => {
            const opts = options || {}
            if (opts.reconcile !== true) {
              selectionResyncRef.current.windowStart = 0
              selectionResyncRef.current.attempts = 0
            }
            const model = opts.model || modelRef.current
            const matches = opts.matches || matchesRef.current
            if (model === null || matches === null || matches.length === 0) return
            const count = matches.length
            const normalized = opts.wrap === false ? index : ((index % count) + count) % count
            if (normalized < 0 || normalized >= count) return
            const seq = ++selectSeqRef.current
            currentRef.current = normalized
            setCurrent(normalized)
            const range = rangeFor(model, matches[normalized])
            if (range === null) {
              selectionActiveRef.current = false
              return
            }
            selectionActiveRef.current = false
            clearSelection()
            const applied = await applyRange(
              range,
              model.flow,
              opts.scroll !== false,
              () => seq === selectSeqRef.current,
            )
            if (seq === selectSeqRef.current) selectionActiveRef.current = applied
          }, [])

          const runSearch = useCallback((searchText, options) => {
            const root = rootOf()
            const flow = root === null ? null : root.querySelector('[data-chat-flow]')
            if (flow === null) {
              matchesRef.current = []
              modelRef.current = null
              currentRef.current = 0
              setTotal(0)
              setCurrent(0)
              setCapped(false)
              setNoChat(true)
              selectionActiveRef.current = false
              clearSelection()
              return
            }
            const model = buildTextModel(flow)
            const found = findMatches(model, searchText, options)
            matchesRef.current = found.matches
            modelRef.current = model
            setNoChat(false)
            setCapped(found.capped)
            setTotal(found.matches.length)
            if (found.matches.length === 0) {
              currentRef.current = 0
              setCurrent(0)
              selectionActiveRef.current = false
              clearSelection()
              return
            }
            const initial = startsNearBottom(flow) ? found.matches.length - 1 : 0
            currentRef.current = initial
            setCurrent(initial)
            void selectMatch(initial, { model, matches: found.matches })
          }, [rootOf, selectMatch])

          const refreshSearch = useCallback((searchText, options) => {
            const root = rootOf()
            const flow = root === null ? null : root.querySelector('[data-chat-flow]')
            if (flow === null) {
              matchesRef.current = []
              modelRef.current = null
              currentRef.current = 0
              setTotal(0)
              setCurrent(0)
              setCapped(false)
              setNoChat(true)
              if (selectionActiveRef.current) {
                selectionActiveRef.current = false
                clearSelection()
              }
              return
            }
            const model = buildTextModel(flow)
            const found = findMatches(model, searchText, options)
            matchesRef.current = found.matches
            modelRef.current = model
            setNoChat(false)
            setCapped(found.capped)
            setTotal(found.matches.length)
            if (found.matches.length === 0) {
              currentRef.current = 0
              setCurrent(0)
              if (selectionActiveRef.current) {
                selectionActiveRef.current = false
                clearSelection()
              }
              return
            }
            const selected = selectionActiveRef.current ? selectionMatchIndex(model, found.matches) : -1
            if (selected >= 0) {
              selectionResyncRef.current.windowStart = 0
              selectionResyncRef.current.attempts = 0
              currentRef.current = selected
              setCurrent(selected)
              return
            }
            const next = Math.min(currentRef.current, found.matches.length - 1)
            currentRef.current = next
            setCurrent(next)
            if (selectionActiveRef.current) {
              const now = Date.now()
              const resync = selectionResyncRef.current
              if (now - resync.windowStart > 1000) {
                resync.windowStart = now
                resync.attempts = 0
              }
              resync.attempts += 1
              if (resync.attempts > 3) {
                selectionActiveRef.current = false
                clearSelection()
                return
              }
              void selectMatch(next, { model, matches: found.matches, scroll: false, reconcile: true })
            }
          }, [rootOf, selectMatch])

          const go = useCallback((delta) => {
            const count = matchesRef.current.length
            if (count === 0) return
            const next = currentRef.current + delta
            if (!wrap && (next < 0 || next >= count)) return
            void selectMatch(next, { wrap })
          }, [selectMatch, wrap])

          useEffect(() => {
            openRef.current = open
          }, [open])

          // A new session starts with a fresh, closed find bar.
          useEffect(() => {
            openRef.current = false
            setOpen(false)
            setQuery('')
            setSubmittedQuery('')
            setHistoryState('idle')
            setPagesLoaded(0)
            setTotal(0)
            setCurrent(0)
            setCapped(false)
            setNoChat(false)
            selectSeqRef.current += 1
            loadSeqRef.current += 1
            previousFocusRef.current = null
            composingRef.current = false
            compositionEndedAtRef.current = 0
            selectionActiveRef.current = false
            clearSelection()
          }, [sessionId])

          // Ctrl+F opens or refocuses the bar only for the conversation that owns focus.
          useEffect(() => {
            const onKeyDown = (event) => {
              if (event.defaultPrevented) return
              if (composingRef.current || event.isComposing || event.keyCode === 229) return
              if (openRef.current && event.key === 'Escape') {
                const panel = panelRef.current
                const root = rootOf()
                const activeRoot = activeConversationRoot()
                const inPanel = panel !== null && event.target instanceof Node && panel.contains(event.target)
                if (inPanel || (root !== null && activeRoot === root)) {
                  event.preventDefault()
                  event.stopPropagation()
                  closeFind()
                }
                return
              }
              if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return
              if (typeof event.key !== 'string' || event.key.toLowerCase() !== 'f') return
              const root = activeConversationRoot()
              if (root === null || root !== rootOf()) return
              if (root.querySelector('[data-chat-flow]') === null) return
              event.preventDefault()
              event.stopPropagation()
              openFind()
            }
            document.addEventListener('keydown', onKeyDown, true)
            return () => document.removeEventListener('keydown', onKeyDown, true)
          }, [closeFind, openFind, rootOf])

          useEffect(() => {
            if (!open) return
            const onPointerDown = (event) => {
              const panel = panelRef.current
              if (panel !== null && event.target instanceof Node && panel.contains(event.target)) return
              selectSeqRef.current += 1
              selectionActiveRef.current = false
              clearSelection()
            }
            document.addEventListener('pointerdown', onPointerDown, true)
            return () => document.removeEventListener('pointerdown', onPointerDown, true)
          }, [open])

          // A closed panel or an edited/unsent query leaves no stale result or selection behind.
          useEffect(() => {
            if (open && hasSubmittedQuery) return
            selectSeqRef.current += 1
            matchesRef.current = []
            modelRef.current = null
            currentRef.current = 0
            setTotal(0)
            setCurrent(0)
            setCapped(false)
            setNoChat(false)
            setHistoryState('idle')
            setPagesLoaded(0)
            selectionActiveRef.current = false
            clearSelection()
            if (!open) setSubmittedQuery('')
          }, [open, hasSubmittedQuery])

          // The first Enter-submitted query loads older history before the first scan.
          useEffect(() => {
            if (!open || !hasSubmittedQuery || openState !== 'open') return
            let cancelled = false
            const runId = ++loadSeqRef.current
            const binding = ctx.sessions.binding(sessionId)
            if (binding === undefined) {
              setHistoryState('partial')
              return undefined
            }
            if (!binding.session.getSnapshot().hasMore) {
              setHistoryState('ready')
              return undefined
            }
            if (durableEventCount(binding) >= MAX_HISTORY_EVENTS) {
              setHistoryState('tooLarge')
              return undefined
            }
            setHistoryState('loading')
            setPagesLoaded(0)
            ;(async () => {
              let pages = 0
              let idleWaits = 0
              try {
                while (!cancelled) {
                  const snapshot = binding.session.getSnapshot()
                  if (!snapshot.hasMore) break
                  if (snapshot.loadingOlder) {
                    idleWaits += 1
                    if (idleWaits > 600) throw new Error('history-stalled')
                    await wait(30)
                    continue
                  }
                  idleWaits = 0
                  if (pages >= MAX_HISTORY_PAGES || durableEventCount(binding) >= MAX_HISTORY_EVENTS) {
                    throw new Error('history-too-large')
                  }
                  const before = durableEventCount(binding)
                  await binding.session.loadOlder()
                  const after = durableEventCount(binding)
                  if (after <= before) {
                    await wait(50)
                    if (binding.session.getSnapshot().hasMore && durableEventCount(binding) <= before) {
                      throw new Error('history-no-progress')
                    }
                  }
                  pages += 1
                  if (cancelled || runId !== loadSeqRef.current) return
                  setPagesLoaded(pages)
                  await nextFrame()
                }
                if (cancelled || runId !== loadSeqRef.current) return
                await settleFrames(4)
                if (!cancelled && runId === loadSeqRef.current) setHistoryState('ready')
              } catch (error) {
                if (!cancelled && runId === loadSeqRef.current) {
                  setHistoryState(error instanceof Error && error.message === 'history-too-large' ? 'tooLarge' : 'partial')
                }
              }
            })()
            return () => {
              cancelled = true
            }
          }, [hasSubmittedQuery, open, openState, sessionId])

          // Search only after history loading has settled (or failed softly).
          useEffect(() => {
            if (!open || !hasSubmittedQuery) return
            if (historyState !== 'ready' && historyState !== 'partial' && historyState !== 'tooLarge') return
            const timer = setTimeout(() => {
              runSearch(submittedQuery, { caseSensitive, wholeWord })
            }, 80)
            return () => clearTimeout(timer)
          }, [caseSensitive, hasSubmittedQuery, historyState, open, runSearch, submittedQuery, wholeWord])

          // Durable session updates invalidate DOM ranges; refresh counts without stealing the view.
          useEffect(() => {
            if (!open || !hasSubmittedQuery || historyState === 'idle' || historyState === 'loading') return
            const binding = ctx.sessions.binding(sessionId)
            if (binding === undefined) return undefined
            let timer = null
            const unsubscribe = binding.eventSource.subscribe(() => {
              const change = binding.eventSource.getSnapshot().change
              let durable = change.kind === 'settle-assistant'
              if ((change.kind === 'append' || change.kind === 'prepend' || change.kind === 'replace') && !durable) {
                durable = change.entries.some(entry => entry.type === 'event')
              }
              if (!durable) return
              if (timer !== null) clearTimeout(timer)
              timer = setTimeout(() => {
                timer = null
                if (openRef.current) refreshSearch(submittedQuery, { caseSensitive, wholeWord })
              }, 250)
            })
            return () => {
              unsubscribe()
              if (timer !== null) clearTimeout(timer)
            }
          }, [caseSensitive, hasSubmittedQuery, historyState, open, refreshSearch, sessionId, submittedQuery, wholeWord])

          // Local disclosure and view changes alter visibility without emitting a session event.
          useEffect(() => {
            if (!open || !hasSubmittedQuery || historyState === 'idle' || historyState === 'loading') return undefined
            const root = rootOf()
            if (root === null) return undefined
            let timer = null
            const refersToFlow = node => node instanceof Element
              && (node.matches('[data-chat-flow]') || node.querySelector('[data-chat-flow]') !== null)
            const relevant = (record) => {
              const anchor = anchorRef.current
              if (anchor !== null && (record.target === anchor || anchor.contains(record.target))) return false
              if (record.type === 'childList') {
                for (const node of record.addedNodes) {
                  if (refersToFlow(node)) return true
                }
                for (const node of record.removedNodes) {
                  if (refersToFlow(node)) return true
                }
              }
              const target = record.target instanceof Element ? record.target : record.target.parentElement
              if (target === null) return false
              return target.closest('[data-chat-flow]') !== null || refersToFlow(target)
            }
            const schedule = () => {
              if (timer !== null) clearTimeout(timer)
              timer = setTimeout(() => {
                timer = null
                if (openRef.current) refreshSearch(submittedQuery, { caseSensitive, wholeWord })
              }, 300)
            }
            const observer = new MutationObserver(records => {
              if (records.some(relevant)) schedule()
            })
            observer.observe(root, {
              subtree: true,
              childList: true,
              attributes: true,
              attributeFilter: ['hidden', 'inert', 'open', 'aria-hidden', 'data-turn-process-hidden', 'data-chat-group-part', 'data-variant', 'class', 'style'],
            })
            const ancestorObserver = new MutationObserver(records => {
              if (records.some(record => record.attributeName === 'inert')) schedule()
            })
            if (document.documentElement !== null) {
              ancestorObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['inert'], subtree: true })
            }
            return () => {
              observer.disconnect()
              ancestorObserver.disconnect()
              if (timer !== null) clearTimeout(timer)
            }
          }, [caseSensitive, hasSubmittedQuery, historyState, open, refreshSearch, rootOf, submittedQuery, wholeWord])

          useEffect(() => {
            if (!open) return
            const input = inputRef.current
            if (input === null) return
            input.focus({ preventScroll: true })
            input.select()
            if (matchesRef.current.length === 0) return undefined
            const timer = setTimeout(() => {
              if (openRef.current) void selectMatch(currentRef.current, { scroll: false })
            }, 0)
            return () => clearTimeout(timer)
          }, [focusTick, open, selectMatch])

          const changeQuery = (event) => {
            setQuery(event.target.value)
            setSubmittedQuery('')
            setHistoryState('idle')
            setPagesLoaded(0)
            resetResults()
          }

          const toggleCase = () => {
            setCaseSensitive(value => !value)
            if (hasSubmittedQuery) resetResults()
          }

          const toggleWholeWord = () => {
            setWholeWord(value => !value)
            if (hasSubmittedQuery) resetResults()
          }

          const toggleWrap = () => {
            setWrap(value => !value)
          }

          const onInputKeyDown = (event) => {
            if (composingRef.current || event.isComposing || event.keyCode === 229) return
            if (event.key === 'Enter' && Date.now() - compositionEndedAtRef.current < 100) return
            if (event.key === 'Enter') {
              event.preventDefault()
              if (query.length === 0) return
              if (query !== submittedQuery) {
                setSubmittedQuery(query)
                return
              }
              go(event.shiftKey ? -1 : 1)
            } else if (event.key === 'Escape') {
              event.preventDefault()
              event.stopPropagation()
              closeFind()
            }
          }

          const onPanelPointerUp = (event) => {
            if (event.target instanceof Element && event.target.closest('[data-notepad-ctrlf-close]') !== null) return
            if (matchesRef.current.length === 0) return
            setTimeout(() => {
              if (openRef.current) void selectMatch(currentRef.current, { scroll: false })
            }, 0)
          }

          const countText = !hasSubmittedQuery
            ? ''
            : historyState === 'loading'
              ? '…'
              : `${total === 0 ? 0 : current + 1}/${total}${capped ? '+' : ''}`

          let status = null
          if (hasQuery && !hasSubmittedQuery) {
            status = tr('pressEnter')
          } else if (historyState === 'loading') {
            status = tr('loading')
            if (pagesLoaded > 0) status += ` (${pagesLoaded})`
          } else if (historyState === 'partial') {
            status = tr('partial')
          } else if (historyState === 'tooLarge') {
            status = tr('tooLarge')
          } else if (noChat) {
            status = tr('noChat')
          }

          const widthStyle = open ? { display: 'block', width: '100%' } : { display: 'contents' }

          if (!open) {
            return h('div', { ref: anchorRef, style: widthStyle })
          }

          return h(
            'div',
            { ref: anchorRef, style: widthStyle },
            h('style', { key: 'style' }, CSS),
            h(
              'div',
              {
                ref: panelRef,
                className: 'dsh-notepad-ctrlf-card',
                role: 'search',
                'aria-label': tr('label'),
                onPointerUp: onPanelPointerUp,
              },
              h(
                'div',
                { className: 'dsh-notepad-ctrlf-row' },
                h('input', {
                  ref: inputRef,
                  className: 'dsh-notepad-ctrlf-input',
                  type: 'text',
                  value: query,
                  placeholder: tr('placeholder'),
                  'aria-label': tr('label'),
                  autoComplete: 'off',
                  autoCorrect: 'off',
                  spellCheck: false,
                  'data-notepad-ctrlf-input': '',
                  onChange: changeQuery,
                  onKeyDown: onInputKeyDown,
                  onCompositionStart: () => {
                    composingRef.current = true
                  },
                  onCompositionEnd: () => {
                    composingRef.current = false
                    compositionEndedAtRef.current = Date.now()
                  },
                  onBlur: () => {
                    composingRef.current = false
                  },
                }),
                h(
                  'span',
                  { className: 'dsh-notepad-ctrlf-count', 'aria-live': 'polite' },
                  countText,
                ),
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'dsh-notepad-ctrlf-button',
                    'aria-label': tr('matchCase'),
                    title: tr('matchCase'),
                    'aria-pressed': caseSensitive,
                    onMouseDown: event => event.preventDefault(),
                    onClick: toggleCase,
                  },
                  'Aa',
                ),
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'dsh-notepad-ctrlf-button',
                    'aria-label': tr('wholeWord'),
                    title: tr('wholeWord'),
                    'aria-pressed': wholeWord,
                    onMouseDown: event => event.preventDefault(),
                    onClick: toggleWholeWord,
                  },
                  'ab',
                ),
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'dsh-notepad-ctrlf-button',
                    'aria-label': tr('wrap'),
                    title: tr('wrap'),
                    'aria-pressed': wrap,
                    onMouseDown: event => event.preventDefault(),
                    onClick: toggleWrap,
                  },
                  '↻',
                ),
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'dsh-notepad-ctrlf-button',
                    'aria-label': tr('previous'),
                    title: tr('previous'),
                    disabled: total === 0 || historyState === 'loading' || (!wrap && current <= 0),
                    onMouseDown: event => event.preventDefault(),
                    onClick: () => go(-1),
                  },
                  '↑',
                ),
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'dsh-notepad-ctrlf-button',
                    'aria-label': tr('next'),
                    title: tr('next'),
                    disabled: total === 0 || historyState === 'loading' || (!wrap && current >= total - 1),
                    onMouseDown: event => event.preventDefault(),
                    onClick: () => go(1),
                  },
                  '↓',
                ),
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'dsh-notepad-ctrlf-button',
                    'aria-label': tr('close'),
                    title: tr('close'),
                    'data-notepad-ctrlf-close': '',
                    onClick: closeFind,
                  },
                  '×',
                ),
              ),
              status === null
                ? null
                : h('div', { className: 'dsh-notepad-ctrlf-status' }, status),
            ),
          )
        }

        ctx.slots.inject('conversation.input.dock', () => ctx.slots.register({
          name: 'conversation.input.dock',
          id: 'notepad-ctrlf',
          order: 50,
          locale: NS,
        }, ChatFind))
      },
    }
  },
})
