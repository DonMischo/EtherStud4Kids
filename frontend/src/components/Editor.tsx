import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import { useEditor, EditorContent } from '@tiptap/react'
import { Extension, Mark } from '@tiptap/core'
import { Plugin } from 'prosemirror-state'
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
import { Markdown } from 'tiptap-markdown'
import Toolbar from './Toolbar'
import * as Y from 'yjs'
import { WebsocketProvider } from 'y-websocket'
import type { Participant } from '../types'
import { api } from '../api'

interface Props {
  roomCode: string
  participant: Participant
  initialYdocState?: string | null
  onKicked?: () => void
}

const WS_BASE = `${window.location.protocol === 'https:' ? 'wss' : 'ws'}://${window.location.host}/ws`

interface PendingActivity { inserted: string; deletedChars: number }

// Invisible mark that records who typed each character.
// Teacher text gets owner="teacher", students get owner=their color.
// This is what the ownership filter checks — the visual color is separate.
const OwnerMark = Mark.create({
  name: 'owner',
  priority: 1001,
  keepOnSplit: false,
  excludes: '',
  addAttributes() {
    return {
      owner: {
        default: null,
        parseHTML: el => el.getAttribute('data-owner'),
        renderHTML: attrs => attrs.owner ? { 'data-owner': attrs.owner } : {},
      },
    }
  },
  parseHTML() { return [{ tag: 'span[data-owner]' }] },
  renderHTML({ HTMLAttributes }) { return ['span', HTMLAttributes, 0] },
})

// Sets stored marks so every keystroke is tagged with the owner identity.
// Teacher: owner mark only (no color). Student: color mark + owner mark.
function applyStoredMarks(view: any, color: string, isTeacher: boolean) {
  const { state } = view
  const ownerType = state.schema.marks.owner
  const colorType = state.schema.marks.textStyle
  if (!ownerType) return

  const ownerValue = isTeacher ? 'teacher' : color
  const current = state.storedMarks?.find((m: any) => m.type === ownerType)
  if (current?.attrs.owner === ownerValue) return

  const marks: any[] = [ownerType.create({ owner: ownerValue })]
  if (!isTeacher && colorType) marks.push(colorType.create({ color }))

  const tr = state.tr.setStoredMarks(marks)
  tr.setMeta('addToHistory', false)
  view.dispatch(tr)
}

// Keeps stored marks fresh on every cursor move and after every keystroke.
function makeAutoColorExtension(color: string, isTeacher: boolean) {
  return Extension.create({
    name: 'autoColor',
    onCreate() { applyStoredMarks(this.editor.view, color, isTeacher) },
    onSelectionUpdate() {
      if (this.editor.state.selection.from !== this.editor.state.selection.to) return
      applyStoredMarks(this.editor.view, color, isTeacher)
    },
    onUpdate() {
      if (this.editor.state.selection.from !== this.editor.state.selection.to) return
      applyStoredMarks(this.editor.view, color, isTeacher)
    },
  })
}

// Keeps at least `count` unclaimed empty paragraphs at the bottom so students
// always have blank lines available to claim and type on.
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

          // Count unclaimed empty paragraphs at the very end (stop at first non-empty/claimed)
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

// Claims unowned block nodes (paragraphs, headings, etc.) when a student
// first modifies them, and blocks others from editing claimed blocks.
// Teachers bypass this entirely.
function makeLineOwnershipExtension(myColor: string, isTeacher = false) {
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
        },
      }]
    },

    addProseMirrorPlugins() {
      return [
        // Auto-claim: on any local edit, stamp my ownership on all affected blocks.
        // Uses nodesBetween over the full inserted range so large pastes don't miss blocks.
        new Plugin({
          appendTransaction(transactions, _old, newState) {
            if (transactions.some(t => t.getMeta('y-sync$') || t.getMeta('lineClaim') || t.getMeta('trailingLines'))) return null

            const ranges: { from: number; to: number }[] = []
            for (const tr of transactions) {
              if (!tr.docChanged || tr.getMeta('y-sync$')) continue
              tr.mapping.maps.forEach(m =>
                m.forEach((_oF, _oT, nF, nT) => {
                  ranges.push({ from: nF, to: Math.max(nF, nT) })
                })
              )
            }
            if (!ranges.length) return null

            const ownerValue = isTeacher ? 'teacher' : myColor
            const claimTr = newState.tr
            let changed = false
            const done = new Set<number>()
            const ownerType = newState.schema.marks.owner

            for (const { from, to } of ranges) {
              const safeFrom = Math.max(0, from - 1)
              const safeTo = Math.min(newState.doc.content.size, to + 1)

              // 1. Walk every block node in the inserted range and claim it
              try {
                newState.doc.nodesBetween(safeFrom, safeTo, (node: any, pos: number) => {
                  if (!node.isBlock || node.isLeaf) return true
                  if (done.has(pos)) return true
                  done.add(pos)
                  if (node.attrs?.lineOwner !== ownerValue) {
                    try {
                      claimTr.setNodeMarkup(pos, undefined, { ...node.attrs, lineOwner: ownerValue })
                      changed = true
                    } catch {}
                  }
                  return true
                })
              } catch {}

              // 2. Stamp owner mark on inserted text spans (covers paste)
              if (ownerType && to > from) {
                try { claimTr.addMark(from, to, ownerType.create({ owner: myColor })); changed = true } catch {}
              }
            }

            if (!changed) return null
            claimTr.setMeta('lineClaim', true)
            return claimTr
          },
        }),

        // Guard: block students from editing lines claimed by someone else.
        // Teachers skip this — they can edit anything.
        ...(!isTeacher ? [new Plugin({
          filterTransaction(tr, state) {
            if (tr.getMeta('y-sync$') || tr.getMeta('lineClaim')) return true
            if (!tr.docChanged) return true

            for (const step of tr.steps) {
              const json = (step as any).toJSON()
              if (!['replace', 'replaceAround'].includes(json?.stepType)) continue
              const { from, to } = json

              let blocked = false
              state.doc.nodesBetween(
                Math.max(0, from - 1),
                Math.min(state.doc.content.size, (to ?? from) + 1),
                (node: any) => {
                  if (!node.isBlock || node.isLeaf) return true
                  const owner = node.attrs?.lineOwner
                  if (owner && owner !== myColor) { blocked = true; return false }
                }
              )
              if (blocked) return false
            }
            return true
          },
        })] : []),
      ]
    },
  })
}

// Blocks students from deleting or overwriting text owned by someone else.
// Checks the hidden owner mark — works even when text has no visible color.
function makeOwnershipExtension(myColor: string) {
  return Extension.create({
    name: 'ownershipEnforcement',
    addProseMirrorPlugins() {
      return [new Plugin({
        filterTransaction(tr, state) {
          if (tr.getMeta('y-sync$') || tr.getMeta('lineClaim') || tr.getMeta('trailingLines') || !tr.docChanged) return true

          for (const step of tr.steps) {
            const json = (step as any).toJSON()
            if (json.stepType !== 'replace') continue
            const { from, to } = json
            if (to <= from) continue // pure insertion, nothing deleted

            let blocked = false
            state.doc.nodesBetween(from, to, (node: any) => {
              if (!node.isText) return true
              const ownerMark = node.marks.find((m: any) => m.type.name === 'owner')
              if (!ownerMark) return true // no owner tag = allow (legacy text)
              const owner = ownerMark.attrs.owner
              if (owner && owner !== myColor) { blocked = true; return false }
            })
            if (blocked) return false
          }
          return true
        },
      })]
    },
  })
}

// Stamps every text node and block node in a paste slice with the owner's
// identity so ownership arrives in the same Yjs update as the content.
function stampSlice(slice: Slice, ownerValue: string): Slice {
  function stampFragment(fragment: Fragment): Fragment {
    const nodes: any[] = []
    fragment.forEach((node: any) => {
      if (node.isText) {
        const ownerMarkType = node.type.schema.marks.owner
        if (ownerMarkType) {
          const marks = node.marks.filter((m: any) => m.type.name !== 'owner')
          nodes.push(node.mark([...marks, ownerMarkType.create({ owner: ownerValue })]))
        } else {
          nodes.push(node)
        }
      } else {
        const newContent = stampFragment(node.content)
        if (node.isBlock && !node.isLeaf) {
          try {
            nodes.push(node.type.create({ ...node.attrs, lineOwner: ownerValue }, newContent, node.marks))
          } catch {
            nodes.push(node.copy(newContent))
          }
        } else {
          nodes.push(node.copy(newContent))
        }
      }
    })
    return Fragment.from(nodes)
  }
  return new Slice(stampFragment(slice.content), slice.openStart, slice.openEnd)
}

export interface EditorHandle {
  getHTML(): string
  getYdocState(): string  // base64-encoded Yjs update
}

const Editor = forwardRef<EditorHandle, Props>(function Editor({ roomCode, participant, initialYdocState, onKicked }: Props, ref) {
  const ydoc = useMemo(() => {
    const doc = new Y.Doc()
    if (initialYdocState)
      Y.applyUpdate(doc, Uint8Array.from(atob(initialYdocState), c => c.charCodeAt(0)))
    return doc
  }, [])

  const provider = useMemo(() => new WebsocketProvider(
    WS_BASE, roomCode, ydoc,
    { params: { token: participant.session_token } }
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
      if (event?.code === 4003) {
        localStorage.removeItem(`session_${roomCode}`)
        onKicked?.()
      }
    })
    provider.awareness.setLocalStateField('user', { name: participant.name, color: participant.color })
    return () => {
      flushTimer.current && clearTimeout(flushTimer.current)
      flush()
      provider.destroy()
    }
  }, [provider, participant])

  const extensions = useMemo(() => [
    StarterKit.configure({ history: false }),
    TextStyle, Color, Underline, Highlight,
    TextAlign.configure({ types: ['heading', 'paragraph'] }),
    Table.configure({ resizable: true }), TableRow, TableHeader, TableCell,
    Image.configure({ allowBase64: true }),
    Markdown.configure({ html: false, transformPastedText: true }),
    OwnerMark,
    Collaboration.configure({ document: ydoc }),
    CollaborationCursor.configure({ provider, user: { name: participant.name, color: participant.color } }),
    makeAutoColorExtension(participant.color, participant.is_teacher),
    makeLineOwnershipExtension(participant.color, participant.is_teacher),
    makeEnsureTrailingLinesExtension(10),
    ...(!participant.is_teacher ? [makeOwnershipExtension(participant.color)] : []),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ], []) // extensions are immutable after editor init; ydoc/provider are stable refs

  const editor = useEditor({
    extensions,
    editorProps: {
      attributes: { style: 'min-height: 400px; outline: none; padding: 16px; font-size: 16px; line-height: 1.7; color: var(--text-primary);' },
      transformPasted(slice) {
        const ownerValue = participant.is_teacher ? 'teacher' : participant.color
        return stampSlice(slice, ownerValue)
      },
      handlePaste(view, event) {
        const items = Array.from(event.clipboardData?.items ?? [])
        const imageItem = items.find(i => i.type.startsWith('image/'))
        if (!imageItem) return false
        event.preventDefault()
        const file = imageItem.getAsFile()
        if (!file) return false
        fileToBase64(file).then(src => {
          view.dispatch(view.state.tr.replaceSelectionWith(
            view.state.schema.nodes.image.create({ src })
          ))
        })
        return true
      },
      handleDrop(view, event) {
        const files = Array.from((event as DragEvent).dataTransfer?.files ?? [])
        const imageFile = files.find(f => f.type.startsWith('image/'))
        if (!imageFile) return false
        event.preventDefault()
        fileToBase64(imageFile).then(src => {
          const pos = view.posAtCoords({ left: event.clientX, top: event.clientY })
          view.dispatch(view.state.tr.insert(
            pos?.pos ?? view.state.selection.anchor,
            view.state.schema.nodes.image.create({ src })
          ))
        })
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

  useImperativeHandle(ref, () => ({
    getHTML: () => editor?.getHTML() ?? '',
    getYdocState: () => btoa(String.fromCharCode(...Y.encodeStateAsUpdate(ydoc))),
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
        {editor && <Toolbar editor={editor} />}
      </div>
      <EditorContent editor={editor} />
    </div>
  )
})

export default Editor

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
}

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
