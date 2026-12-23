import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import { useEditor, EditorContent, type Editor as TiptapEditor } from '@tiptap/react'
import { Extension } from '@tiptap/core'
import { Plugin, PluginKey, TextSelection } from 'prosemirror-state'
import { Decoration, DecorationSet } from 'prosemirror-view'
import { Fragment, Slice } from 'prosemirror-model'
import StarterKit from '@tiptap/starter-kit'
import Collaboration from '@tiptap/extension-collaboration'
import CollaborationCursor from '@tiptap/extension-collaboration-cursor'
import TextStyle from '@tiptap/extension-text-style'
import { Color } from '@tiptap/extension-color'
import Underline from '@tiptap/extension-underline'
import Highlight from '@tiptap/extension-highlight'
import TextAlign from '@tiptap/extension-text-align'
import Table from '@tiptap/extension-table'
import TableRow from '@tiptap/extension-table-row'
import TableHeader from '@tiptap/extension-table-header'
import TableCell from '@tiptap/extension-table-cell'
import Image from '@tiptap/extension-image'
import Link from '@tiptap/extension-link'
import { Markdown } from 'tiptap-markdown'
import Toolbar from './Toolbar'
import * as Y from 'yjs'
import { WebsocketProvider } from 'y-websocket'
import type { Participant, RoomMode } from '../types'
import { api } from '../api'
import { bytesToBase64 } from '../base64'

interface Props {
  roomCode: string
  participant: Participant
  initialYdocState?: string | null
  mode: RoomMode
  readOnly?: boolean
  onSessionEnded?: (kicked: boolean) => void
  onModeChange?: (mode: RoomMode) => void
}

const WS_BASE = `${window.location.protocol === 'https:' ? 'wss' : 'ws'}://${window.location.host}/ws`

interface PendingActivity { inserted: string; deletedChars: number }

// Applies the student's colour as a stored mark so every typed character
// is coloured. Teachers type in the default (unstyled) colour.
function applyStoredColor(view: any, color: string, isTeacher: boolean) {
  if (isTeacher) return
  const { state } = view
  const colorType = state.schema.marks.textStyle
  if (!colorType) return
  const current = state.storedMarks?.find((m: any) => m.type === colorType)
  if (current?.attrs.color === color) return
  const tr = state.tr.setStoredMarks([colorType.create({ color })])
  tr.setMeta('addToHistory', false)
  view.dispatch(tr)
}

// Keeps the colour stored mark fresh on every cursor move / keystroke.
function makeAutoColorExtension(color: string, isTeacher: boolean) {
  return Extension.create({
    name: 'autoColor',
    onCreate() { applyStoredColor(this.editor.view, color, isTeacher) },
    onSelectionUpdate() {
      if (this.editor.state.selection.from !== this.editor.state.selection.to) return
      applyStoredColor(this.editor.view, color, isTeacher)
    },
    onUpdate() {
      if (this.editor.state.selection.from !== this.editor.state.selection.to) return
      applyStoredColor(this.editor.view, color, isTeacher)
    },
  })
}

// Keeps at least `count` unclaimed empty paragraphs at the bottom.
function makeEnsureTrailingLinesExtension(count = 10) {
  return Extension.create({
    name: 'ensureTrailingLines',
    addProseMirrorPlugins() {
      return [new Plugin({
        appendTransaction(transactions, _old, newState) {
          if (transactions.some(t => t.getMeta('trailingLines'))) return null
          if (transactions.some(t => t.getMeta('y-sync$'))) return null
          if (transactions.some(t => t.getMeta('lineClaim'))) return null
          if (!transactions.some(t => t.docChanged)) return null

          const doc = newState.doc
          const paraType = newState.schema.nodes.paragraph
          if (!paraType) return null

          let trailing = 0
          for (let i = doc.childCount - 1; i >= 0; i--) {
            const child = doc.child(i)
            if (child.type === paraType && !child.attrs.lineOwner && child.content.size === 0)
              trailing++
            else break
          }
          if (trailing >= count) return null

          const tr = newState.tr
          for (let i = 0; i < count - trailing; i++)
            tr.insert(tr.doc.content.size, paraType.create())
          tr.setMeta('trailingLines', true)
          return tr
        },
      })]
    },
  })
}

// Collapsible headings: clicking the ▼/▶ toggle before a heading hides/shows
// all content between that heading and the next same-or-higher-level heading.
// Collapse state is per-client view state — not synced to collaborators.
function makeCollapsibleHeadingsExtension() {
  return Extension.create({
    name: 'collapsibleHeadings',

    onCreate() {
      if (!document.getElementById('es-collapse-styles')) {
        const style = document.createElement('style')
        style.id = 'es-collapse-styles'
        style.textContent = [
          '.es-collapsed { display: none !important; }',
          '.es-collapse-btn {',
          '  display: inline-flex; align-items: center; justify-content: center;',
          '  width: 16px; height: 16px; cursor: pointer; user-select: none;',
          '  font-size: 9px; color: var(--text-muted, #888); margin-right: 4px;',
          '  border-radius: 3px; vertical-align: middle; flex-shrink: 0;',
          '  transition: background 0.1s; line-height: 1;',
          '}',
          '.es-collapse-btn:hover { background: var(--border, #e5e7eb); color: var(--text-primary, #111); }',
        ].join('\n')
        document.head.appendChild(style)
      }
    },

    addProseMirrorPlugins() {
      const key = new PluginKey<Set<number>>('collapseHeadings')

      return [new Plugin({
        key,
        state: {
          init: () => new Set<number>(),
          apply(tr, value) {
            const toggle: number | undefined = tr.getMeta(key)
            let next = value
            if (toggle !== undefined) {
              next = new Set(value)
              if (next.has(toggle)) next.delete(toggle)
              else next.add(toggle)
            }
            if (tr.docChanged && next.size > 0) {
              const mapped = new Set<number>()
              for (const pos of next) {
                const mp = tr.mapping.map(pos, -1)
                if (mp > 0) mapped.add(mp)
              }
              return mapped
            }
            return next
          },
        },
        props: {
          decorations(state) {
            const collapsed = key.getState(state)!
            const doc = state.doc
            const decorations: Decoration[] = []

            doc.descendants((node, pos) => {
              if (node.type.name !== 'heading') return true
              const isCollapsed = collapsed.has(pos)

              const btn = document.createElement('span')
              btn.className = 'es-collapse-btn'
              btn.contentEditable = 'false'
              btn.textContent = isCollapsed ? '▶' : '▼'
              btn.setAttribute('data-heading-pos', String(pos))

              decorations.push(Decoration.widget(pos + 1, btn, { side: -1, key: `collapse-${pos}` }))

              if (isCollapsed) {
                const level = node.attrs.level as number
                let afterPos = pos + node.nodeSize
                while (afterPos < doc.content.size) {
                  const n = doc.nodeAt(afterPos)
                  if (!n) break
                  if (n.type.name === 'heading' && (n.attrs.level as number) <= level) break
                  decorations.push(Decoration.node(afterPos, afterPos + n.nodeSize, { class: 'es-collapsed' }))
                  afterPos += n.nodeSize
                }
              }
              return false
            })

            return DecorationSet.create(doc, decorations)
          },
          handleDOMEvents: {
            mousedown(view, event) {
              const target = event.target as HTMLElement
              if (!target.classList.contains('es-collapse-btn')) return false
              event.preventDefault()
              const posStr = target.getAttribute('data-heading-pos')
              if (posStr !== null) {
                const pos = parseInt(posStr, 10)
                if (!isNaN(pos)) view.dispatch(view.state.tr.setMeta(key, pos))
              }
              return true
            },
          },
        },
      })]
    },
  })
}

// Ownership rule: each block node carries a `lineOwner` attribute.
// When a user edits a block, they claim it (students → their colour,
// teacher → 'teacher'). Guard (students only) blocks all modifications
// to blocks owned by someone else.
//
// The claim is intentionally DEFERRED by 150 ms via Plugin.view().
// Doing it synchronously in appendTransaction races with y-prosemirror:
// the ReplaceAroundStep from setNodeMarkup conflicts with the text-insert
// step that is still being processed in the Yjs shared type, causing the
// just-typed text to be wiped.
//
// The teacher can override this per block: a `freeBlock` may be edited by
// everyone, a `locked` one by nobody until it is unlocked again.
export function makeLineOwnershipExtension(myColor: string, isTeacher = false, provider: WebsocketProvider) {
  return Extension.create({
    name: 'lineOwnership',

    addGlobalAttributes() {
      return [{
        types: ['paragraph', 'heading', 'blockquote', 'listItem', 'codeBlock'],
        attributes: {
          lineOwner: {
            default: null,
            parseHTML: el => el.getAttribute('data-line-owner') || null,
            renderHTML: attrs => {
              if (!attrs.lineOwner) return {}
              if (attrs.lineOwner === 'teacher') return { 'data-line-owner': attrs.lineOwner }
              return {
                'data-line-owner': attrs.lineOwner,
                style: `border-left: 3px solid ${attrs.lineOwner}; padding-left: 10px;`,
              }
            },
          },
          // Unset has to be null, not false: y-prosemirror skips null but would
          // see false as a change to every block of an existing document.
          freeBlock: {
            default: null,
            parseHTML: el => el.getAttribute('data-free-block') === 'true' || null,
            renderHTML: attrs => attrs.freeBlock
              ? { 'data-free-block': 'true', style: 'background: rgba(34,197,94,0.07); border-left: 3px solid #22c55e; padding-left: 10px;' }
              : {},
          },
          locked: {
            default: null,
            parseHTML: el => el.getAttribute('data-locked') === 'true' || null,
            renderHTML: attrs => attrs.locked
              ? { 'data-locked': 'true', style: 'background: rgba(239,68,68,0.05); border-left: 3px solid #ef4444; padding-left: 10px; opacity: 0.7;' }
              : {},
          },
        },
      }]
    },

    addProseMirrorPlugins() {
      const ownerValue = isTeacher ? 'teacher' : myColor

      // Shared flag: only true when a LOCAL (non-Yjs, non-internal) edit happened.
      // Prevents the deferred claim from firing on incoming remote Yjs updates,
      // which would cause the teacher to overwrite students' unclaimed blocks.
      let hadLocalChange = false

      return [
        // Detect local edits and set the flag.
        new Plugin({
          filterTransaction(tr) {
            if (tr.docChanged &&
                !tr.getMeta('y-sync$') &&
                !tr.getMeta('lineClaim') &&
                !tr.getMeta('blockControl') &&
                !tr.getMeta('trailingLines')) {
              hadLocalChange = true
            }
            return true
          },
        }),

        // Deferred claim: 150 ms after a LOCAL doc change, stamp lineOwner on
        // every unclaimed block that now has content.
        // Skipped entirely for remote Yjs updates — each client claims their own.
        new Plugin({
          view(editorView) {
            let timer: ReturnType<typeof setTimeout> | null = null
            return {
              update(view, prevState) {
                if (prevState.doc === view.state.doc) return
                if (!hadLocalChange) return  // remote Yjs update — don't claim

                if (timer) clearTimeout(timer)
                timer = setTimeout(() => {
                  timer = null
                  hadLocalChange = false  // reset after claim
                  const state = view.state
                  const claimTr = state.tr
                  let changed = false
                  const done = new Set<number>()

                  state.doc.descendants((node: any, pos: number) => {
                    if (!node.isBlock || node.isLeaf || done.has(pos)) return true
                    if (node.attrs?.freeBlock) return false  // belongs to everyone
                    done.add(pos)
                    if (!node.attrs?.lineOwner && node.content.size > 0) {
                      try {
                        claimTr.setNodeMarkup(pos, undefined, { ...node.attrs, lineOwner: ownerValue })
                        changed = true
                      } catch {}
                    }
                    return true
                  })

                  if (changed) {
                    claimTr.setMeta('lineClaim', true)
                    view.dispatch(claimTr)
                  }
                }, 150)
              },
              destroy() { if (timer) clearTimeout(timer) },
            }
          },
        }),

        // Click redirect: clicking into a block owned by someone else moves
        // the cursor to the nearest unowned or self-owned block after it.
        ...(!isTeacher ? [new Plugin({
          props: {
            handleDOMEvents: {
              mousedown(view, event) {
                const coords = view.posAtCoords({ left: (event as MouseEvent).clientX, top: (event as MouseEvent).clientY })
                if (!coords) return false
                const { doc } = view.state
                const safePos = Math.max(0, Math.min(coords.pos, doc.content.size - 1))
                const $pos = doc.resolve(safePos)
                if ($pos.depth < 1) return false
                const curIdx = $pos.index(0)
                const { lineOwner: owner, freeBlock } = doc.child(curIdx).attrs
                if (freeBlock || !owner || owner === myColor) return false

                // Find next unowned or self-owned block
                let targetIdx = -1
                for (let i = curIdx + 1; i < doc.childCount; i++) {
                  const o = doc.child(i).attrs?.lineOwner
                  if (!o || o === myColor) { targetIdx = i; break }
                }
                if (targetIdx === -1) {
                  // Fallback: last block in doc (trailing empty lines are unowned)
                  targetIdx = doc.childCount - 1
                }

                // Compute inside-position of target block
                let offset = 0
                for (let i = 0; i < targetIdx; i++) offset += doc.child(i).nodeSize
                const targetPos = offset + 1

                ;(event as MouseEvent).preventDefault()
                view.dispatch(
                  view.state.tr.setSelection(
                    TextSelection.near(doc.resolve(Math.min(targetPos, doc.content.size)))
                  )
                )
                view.focus()
                return true
              },
            },
          },
        })] : []),

        // Teacher presence broadcast: when the teacher's cursor is inside a
        // student-owned block, publish the block's start position via awareness
        // so students can block edits on it. Awareness is ephemeral — it
        // auto-clears when the teacher disconnects, so no cleanup is needed.
        ...(isTeacher ? [new Plugin({
          view() {
            return {
              update(view, prevState) {
                if (view.state.selection.eq(prevState.selection)) return
                const { $from } = view.state.selection
                if ($from.depth < 1) {
                  provider.awareness.setLocalStateField('teacherBlock', null)
                  return
                }
                const block = $from.node(1)
                const owner = block?.attrs?.lineOwner
                // Only lock student-owned blocks — teacher's own blocks don't need it
                if (owner && owner !== 'teacher') {
                  provider.awareness.setLocalStateField('teacherBlock', $from.before(1))
                } else {
                  provider.awareness.setLocalStateField('teacherBlock', null)
                }
              },
              destroy() {
                provider.awareness.setLocalStateField('teacherBlock', null)
              },
            }
          },
        })] : []),

        // Guard: nobody can modify a locked block. Apart from that, students
        // cannot modify blocks owned by someone else, OR blocks where a teacher
        // is currently present (checked via awareness), unless the block is free.
        // Teachers can edit anything that isn't locked.
        new Plugin({
          filterTransaction(tr, state) {
            if (tr.getMeta('y-sync$') || tr.getMeta('lineClaim') || tr.getMeta('trailingLines')) return true
            if (tr.getMeta('blockControl')) return true  // the teacher's lock / free buttons
            if (!tr.docChanged) return true

            // Collect block positions currently occupied by a teacher
            const teacherBlocks = new Set<number>()
            provider.awareness.getStates().forEach((s: any) => {
              if (s.teacherBlock != null) teacherBlocks.add(s.teacherBlock)
            })

            for (const step of tr.steps) {
              const json = (step as any).toJSON()
              if (!['replace', 'replaceAround', 'addMark', 'removeMark'].includes(json?.stepType)) continue
              const from: number = json.from ?? 0
              const to: number = json.to ?? from

              let blocked = false
              state.doc.nodesBetween(
                from,
                to,
                (node: any, nodePos: number) => {
                  if (!node.isBlock || node.isLeaf) return true
                  if (node.attrs?.locked) { blocked = true; return false }
                  if (isTeacher) return true
                  if (node.attrs?.freeBlock) return false
                  const owner = node.attrs?.lineOwner
                  if (owner && owner !== myColor) { blocked = true; return false }
                  // Block if a teacher is actively in this block right now
                  if (teacherBlocks.has(nodePos)) { blocked = true; return false }
                }
              )
              if (blocked) return false
            }
            return true
          },
        }),
      ]
    },
  })
}

/** Teacher buttons: make the selected blocks free or locked, or (null) normal again. */
export function markSelectedBlocks({ state, view }: TiptapEditor, mark: 'freeBlock' | 'locked' | null) {
  const { from, to } = state.selection
  const tr = state.tr.setMeta('blockControl', true)
  state.doc.nodesBetween(from, to, (node, pos) => {
    if (!('locked' in node.attrs)) return true  // e.g. a list or table: mark what is inside
    tr.setNodeMarkup(pos, undefined, {
      ...node.attrs,
      freeBlock: mark === 'freeBlock' || null,
      locked: mark === 'locked' || null,
    })
    return false
  })
  view.dispatch(tr)
}

// Stamps lineOwner onto every block node in a paste slice so ownership
// arrives atomically in the same Yjs update as the content.
function stampSlice(slice: Slice, ownerValue: string): Slice {
  function stampFragment(fragment: Fragment): Fragment {
    const nodes: any[] = []
    fragment.forEach((node: any) => {
      const newContent = node.content.size > 0 ? stampFragment(node.content) : node.content
      if (node.isBlock && !node.isLeaf) {
        try {
          nodes.push(node.type.create({ ...node.attrs, lineOwner: ownerValue }, newContent, node.marks))
        } catch {
          nodes.push(node.copy(newContent))
        }
      } else {
        nodes.push(node.copy(newContent))
      }
    })
    return Fragment.from(nodes)
  }
  return new Slice(stampFragment(slice.content), slice.openStart, slice.openEnd)
}

export interface EditorHandle {
  getHTML(): string
  getYdocState(): string
  getMarkdown(): string
}

const Editor = forwardRef<EditorHandle, Props>(function Editor({ roomCode, participant, initialYdocState, mode, readOnly = false, onSessionEnded, onModeChange }: Props, ref) {
  const ydoc = useMemo(() => {
    const doc = new Y.Doc()
    if (initialYdocState)
      Y.applyUpdate(doc, Uint8Array.from(atob(initialYdocState), c => c.charCodeAt(0)))
    return doc
  }, [])

  const provider = useMemo(() => new WebsocketProvider(
    WS_BASE, roomCode, ydoc,
    // Connected by the effect below: React may run this twice, which would leave a
    // second connection open, and "connected" could fire before anyone listens.
    { params: { token: participant.session_token }, connect: false }
  ), [ydoc, roomCode, participant.session_token])

  const [connected, setConnected] = useState(false)
  const pending = useRef<PendingActivity>({ inserted: '', deletedChars: 0 })
  const flushTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  function scheduleFlush() {
    if (flushTimer.current) clearTimeout(flushTimer.current)
    flushTimer.current = setTimeout(flush, 1500)
  }

  async function flush() {
    const { inserted, deletedChars } = pending.current
    if (!inserted && !deletedChars) return
    pending.current = { inserted: '', deletedChars: 0 }
    let action: string, detail: string
    if (inserted && deletedChars) {
      action = 'replace'; detail = `replaced ${deletedChars} char${deletedChars !== 1 ? 's' : ''} with "${truncate(inserted)}"`
    } else if (inserted) {
      action = 'insert'; detail = `"${truncate(inserted)}"`
    } else {
      action = 'delete'; detail = `deleted ${deletedChars} char${deletedChars !== 1 ? 's' : ''}`
    }
    try { await api.logActivity(roomCode, participant.session_token, action, detail) } catch {}
  }

  useEffect(() => {
    provider.on('status', (e: any) => setConnected(e?.status === 'connected'))
    provider.on('connection-close', (event: any) => {
      setConnected(false)
      // 4003: kicked just now. 4001: token no longer valid (kicked while offline, or
      // the room is gone); without this the browser would keep reconnecting forever.
      if (event?.code === 4003 || event?.code === 4001) {
        localStorage.removeItem(`session_${roomCode}`)
        onSessionEnded?.(event.code === 4003)
      }
    })
    provider.awareness.setLocalStateField('user', { name: participant.name, color: participant.color })
    provider.connect()
    return () => {
      flushTimer.current && clearTimeout(flushTimer.current)
      flush()
      provider.destroy()
    }
  }, [provider, participant])

  // The teacher announces the writing mode, students follow it.
  useEffect(() => {
    if (participant.is_teacher) {
      provider.awareness.setLocalStateField('roomMode', mode)
      return
    }
    const follow = () => provider.awareness.getStates().forEach((s: any) => {
      if (s.roomMode && s.roomMode !== mode) onModeChange?.(s.roomMode)
    })
    provider.awareness.on('change', follow)
    return () => provider.awareness.off('change', follow)
  }, [provider, participant, mode, onModeChange])

  const extensions = useMemo(() => [
    StarterKit.configure({ history: false }),
    TextStyle, Color, Underline, Highlight,
    TextAlign.configure({ types: ['heading', 'paragraph'] }),
    Table.configure({ resizable: true }), TableRow, TableHeader, TableCell,
    Image.configure({ allowBase64: true }),  // documents from before file uploads contain these
    Link.configure({ autolink: false, linkOnPaste: false }),
    Markdown.configure({ html: false, transformPastedText: true }),
    Collaboration.configure({ document: ydoc }),
    CollaborationCursor.configure({ provider, user: { name: participant.name, color: participant.color } }),
    makeAutoColorExtension(participant.color, participant.is_teacher),
    makeCollapsibleHeadingsExtension(),
    makeLineOwnershipExtension(participant.color, participant.is_teacher, provider),
    makeEnsureTrailingLinesExtension(10),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [])

  const editor = useEditor({
    extensions,
    editorProps: {
      attributes: { style: 'min-height: 400px; outline: none; padding: 16px; font-size: 16px; line-height: 1.7; color: var(--text-primary);' },
      handleKeyDown(view, event) {
        // Bracket wrapping — for everyone: if text is selected, wrap it instead of replacing
        const PAIRS: Record<string, string> = { '[': ']', '{': '}', '(': ')' }
        const close = PAIRS[event.key]
        if (close) {
          const { state } = view
          const { from, to, empty } = state.selection
          if (!empty) {
            event.preventDefault()
            const tr = state.tr
            tr.insertText(close, to)   // insert closing at end first (doesn't shift `from`)
            tr.insertText(event.key, from)
            view.dispatch(tr.setSelection(TextSelection.create(tr.doc, from + 1, to + 1)))
            return true
          }
        }

        if (participant.is_teacher) return false
        const { state } = view
        const { $from } = state.selection
        if ($from.depth < 1) return false
        const myColor = participant.color
        const curIdx = $from.index(0)

        // Backspace at very start of top-level block → would merge with previous block
        if (event.key === 'Backspace' && $from.pos === $from.start(1)) {
          if (curIdx > 0) {
            const prevOwner = state.doc.child(curIdx - 1).attrs?.lineOwner
            if (prevOwner && prevOwner !== myColor) {
              event.preventDefault()
              return true
            }
          }
        }

        // Delete at very end of top-level block → would merge next block in
        if (event.key === 'Delete' && $from.pos === $from.end(1)) {
          if (curIdx < state.doc.childCount - 1) {
            const nextOwner = state.doc.child(curIdx + 1).attrs?.lineOwner
            if (nextOwner && nextOwner !== myColor) {
              event.preventDefault()
              return true
            }
          }
        }

        // ArrowLeft at very start of top-level block → would enter previous block
        if (event.key === 'ArrowLeft' && !event.shiftKey && !event.metaKey && !event.ctrlKey
            && $from.pos === $from.start(1)) {
          if (curIdx > 0) {
            const prevOwner = state.doc.child(curIdx - 1).attrs?.lineOwner
            if (prevOwner && prevOwner !== myColor) {
              event.preventDefault()
              return true
            }
          }
        }

        return false
      },
      transformPasted(slice) {
        const ownerValue = participant.is_teacher ? 'teacher' : participant.color
        return stampSlice(slice, ownerValue)
      },
      handlePaste(_view, event) {
        const items = Array.from(event.clipboardData?.items ?? [])
        const imageItem = items.find(i => i.type.startsWith('image/'))
        if (!imageItem) return false
        event.preventDefault()
        const file = imageItem.getAsFile()
        if (!file) return false
        insertFile(file)
        return true
      },
      handleDrop(view, event) {
        const files = Array.from((event as DragEvent).dataTransfer?.files ?? [])
        if (files.length === 0) return false
        event.preventDefault()
        const pos = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos
        files.forEach(file => insertFile(file, pos))
        return true
      },
    },
    onUpdate({ transaction }) {
      if (transaction.getMeta('y-sync$') || transaction.getMeta('lineClaim') || transaction.getMeta('trailingLines') || !transaction.docChanged) return
      for (const step of transaction.steps) {
        const json = (step as any).toJSON()
        if (json.stepType !== 'replace') continue
        const deletedSize: number = json.to - json.from
        const insertedText = extractText(json.slice?.content ?? [])
        if (deletedSize > 0) pending.current.deletedChars += deletedSize
        if (insertedText) pending.current.inserted += insertedText
      }
      scheduleFlush()
    },
  })

  useEffect(() => { editor?.setEditable(!readOnly) }, [editor, readOnly])

  // Uploads the file and puts it into the text: images as such, documents as a link.
  async function insertFile(file: File, pos?: number) {
    try {
      const { url, filename, is_image } = await api.uploadFile(roomCode, participant.session_token, file)
      if (!editor) return
      const { from, to } = editor.state.selection
      const at = pos === undefined ? { from, to } : Math.min(pos, editor.state.doc.content.size)
      editor.chain().focus().insertContentAt(at, is_image
        ? { type: 'image', attrs: { src: url, alt: filename } }
        : { type: 'text', text: `📎 ${filename}`, marks: [{ type: 'link', attrs: { href: url } }] }
      ).run()
    } catch (e: any) { alert('Fehler: ' + e.message) }
  }

  useImperativeHandle(ref, () => ({
    getHTML: () => editor?.getHTML() ?? '',
    getYdocState: () => bytesToBase64(Y.encodeStateAsUpdate(ydoc)),
    getMarkdown: () => editor?.storage.markdown.getMarkdown() ?? '',
  }), [editor, ydoc])

  return (
    <div style={{ background: 'var(--bg-card)', borderRadius: 10, border: '1.5px solid var(--border)', overflow: 'clip' }}>
      <div style={{
        position: 'sticky', top: 0, zIndex: 20,
        background: 'var(--bg-card)',
        borderBottom: '1px solid var(--border)',
        borderRadius: '10px 10px 0 0',
        boxShadow: '0 2px 6px var(--shadow)',
      }}>
        <div style={{ padding: '4px 12px', fontSize: 12, color: connected ? '#16a34a' : '#dc2626' }}>
          {connected ? '● Connected' : '● Disconnected'}
        </div>
        {editor && !readOnly && (
          <Toolbar
            editor={editor}
            onUploadFile={insertFile}
            onMarkBlocks={participant.is_teacher ? mark => markSelectedBlocks(editor, mark) : undefined}
          />
        )}
      </div>
      <EditorContent editor={editor} />
    </div>
  )
})

export default Editor

function truncate(text: string, max = 40): string {
  const clean = text.replace(/\n/g, '↵')
  return clean.length > max ? clean.slice(0, max) + '…' : clean
}

function extractText(nodes: any[]): string {
  return nodes.map(n => {
    if (n.text) return n.text as string
    if (n.content) return extractText(n.content)
    return ''
  }).join('')
}
