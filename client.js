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
      '[role="button"]', '[aria-hidden="true"]', '[contenteditable="true"]', '[data-chat-history]',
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
      if (parent.closest('[data-chat-node-key], [data-chat-group-key]') === null) return false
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

    function findMatches(model, query) {
      if (query.length === 0) return { matches: [], capped: false }
      const pattern = new RegExp(escapeRegExp(query), 'gi')
      const matches = []
      let found = pattern.exec(model.text)
      while (found !== null && matches.length < MAX_MATCHES) {
        matches.push({ start: found.index, end: found.index + found[0].length })
        found = pattern.exec(model.text)
      }
      return { matches, capped: found !== null }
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
        const start = range.startContainer.nodeType === 3
          ? range.startContainer.parentElement
          : range.startContainer
        if (start !== null && start.scrollIntoView) {
          try {
            start.scrollIntoView({ block: 'center', inline: 'nearest' })
          } catch {
            // A concurrent transcript update can invalidate the landing target.
          }
        }
      }
      return true
    }

    function startsNearBottom(flow) {
      const scroller = flow.closest('[data-conversation-scroll]')
      if (scroller === null) return false
      return scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 80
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

          const [open, setOpen] = useState(false)
          const [query, setQuery] = useState('')
          const [total, setTotal] = useState(0)
          const [current, setCurrent] = useState(0)
          const [capped, setCapped] = useState(false)
          const [historyState, setHistoryState] = useState('idle')
          const [pagesLoaded, setPagesLoaded] = useState(0)
          const [noChat, setNoChat] = useState(false)
          const [focusTick, setFocusTick] = useState(0)

          const hasQuery = query.length > 0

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
            clearSelection()
          }, [])

          const closeFind = useCallback(() => {
            const active = document.activeElement
            const restore = active instanceof HTMLElement && panelRef.current !== null && panelRef.current.contains(active)
              ? previousFocusRef.current
              : null
            previousFocusRef.current = null
            openRef.current = false
            selectSeqRef.current += 1
            loadSeqRef.current += 1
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
            const model = opts.model || modelRef.current
            const matches = opts.matches || matchesRef.current
            if (model === null || matches === null || matches.length === 0) return
            const count = matches.length
            const normalized = ((index % count) + count) % count
            const seq = ++selectSeqRef.current
            currentRef.current = normalized
            setCurrent(normalized)
            const range = rangeFor(model, matches[normalized])
            if (range === null) return
            clearSelection()
            await applyRange(
              range,
              model.flow,
              opts.scroll !== false,
              () => seq === selectSeqRef.current,
            )
          }, [])

          const runSearch = useCallback((searchText) => {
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
              clearSelection()
              return
            }
            const model = buildTextModel(flow)
            const found = findMatches(model, searchText)
            matchesRef.current = found.matches
            modelRef.current = model
            setNoChat(false)
            setCapped(found.capped)
            setTotal(found.matches.length)
            if (found.matches.length === 0) {
              currentRef.current = 0
              setCurrent(0)
              clearSelection()
              return
            }
            const initial = startsNearBottom(flow) ? found.matches.length - 1 : 0
            currentRef.current = initial
            setCurrent(initial)
            void selectMatch(initial, { model, matches: found.matches })
          }, [rootOf, selectMatch])

          const refreshSearch = useCallback((searchText) => {
            const root = rootOf()
            const flow = root === null ? null : root.querySelector('[data-chat-flow]')
            if (flow === null) {
              matchesRef.current = []
              modelRef.current = null
              setTotal(0)
              setCapped(false)
              setNoChat(true)
              return
            }
            const model = buildTextModel(flow)
            const found = findMatches(model, searchText)
            matchesRef.current = found.matches
            modelRef.current = model
            setNoChat(false)
            setCapped(found.capped)
            setTotal(found.matches.length)
            if (found.matches.length === 0) {
              currentRef.current = 0
              setCurrent(0)
              return
            }
            const next = Math.min(currentRef.current, found.matches.length - 1)
            currentRef.current = next
            setCurrent(next)
          }, [rootOf])

          const go = useCallback((delta) => {
            const count = matchesRef.current.length
            if (count === 0) return
            void selectMatch(currentRef.current + delta)
          }, [selectMatch])

          useEffect(() => {
            openRef.current = open
          }, [open])

          // A new session starts with a fresh, closed find bar.
          useEffect(() => {
            openRef.current = false
            setOpen(false)
            setQuery('')
            setHistoryState('idle')
            setPagesLoaded(0)
            setTotal(0)
            setCurrent(0)
            setCapped(false)
            setNoChat(false)
            selectSeqRef.current += 1
            loadSeqRef.current += 1
            previousFocusRef.current = null
            clearSelection()
          }, [sessionId])

          // Ctrl+F opens or refocuses the bar only for the conversation that owns focus.
          useEffect(() => {
            const onKeyDown = (event) => {
              if (event.defaultPrevented) return
              if (event.isComposing || event.keyCode === 229) return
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
              clearSelection()
            }
            document.addEventListener('pointerdown', onPointerDown, true)
            return () => document.removeEventListener('pointerdown', onPointerDown, true)
          }, [open])

          // Clearing the query clears the previous result and any native selection highlight.
          useEffect(() => {
            if (open && hasQuery) return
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
            clearSelection()
          }, [open, hasQuery])

          // The first non-empty query loads older history before the first scan.
          useEffect(() => {
            if (!open || !hasQuery || openState !== 'open') return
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
          }, [open, hasQuery, openState, sessionId])

          // Search only after history loading has settled (or failed softly).
          useEffect(() => {
            if (!open || !hasQuery) return
            if (historyState !== 'ready' && historyState !== 'partial' && historyState !== 'tooLarge') return
            const timer = setTimeout(() => {
              runSearch(query)
            }, 80)
            return () => clearTimeout(timer)
          }, [hasQuery, historyState, open, query, runSearch])

          // Durable session updates invalidate DOM ranges; refresh counts without stealing the view.
          useEffect(() => {
            if (!open || !hasQuery || historyState === 'idle' || historyState === 'loading') return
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
                if (openRef.current) refreshSearch(query)
              }, 250)
            })
            return () => {
              unsubscribe()
              if (timer !== null) clearTimeout(timer)
            }
          }, [hasQuery, historyState, open, query, refreshSearch, sessionId])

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
            resetResults()
          }

          const onInputKeyDown = (event) => {
            if (event.isComposing || event.keyCode === 229) return
            if (event.key === 'Enter') {
              event.preventDefault()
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

          const countText = historyState === 'loading'
            ? '…'
            : `${total === 0 ? 0 : current + 1}/${total}${capped ? '+' : ''}`

          let status = null
          if (historyState === 'loading') {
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
                    'aria-label': tr('previous'),
                    title: tr('previous'),
                    disabled: total === 0 || historyState === 'loading',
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
                    disabled: total === 0 || historyState === 'loading',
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
