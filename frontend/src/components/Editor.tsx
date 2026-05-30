import { useEffect, useMemo, useRef, useCallback } from 'react'
import { useEditor, EditorContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Collaboration from '@tiptap/extension-collaboration'
import CollaborationCursor from '@tiptap/extension-collaboration-cursor'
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

// Accumulate pending activity before flushing to the server.
interface PendingActivity {
  inserted: string
  deletedChars: number
}

export default function Editor({ roomCode, participant, initialYdocState, onKicked }: Props) {
  const ydoc = useMemo(() => {
    const doc = new Y.Doc()
    if (initialYdocState) {
      Y.applyUpdate(doc, Uint8Array.from(atob(initialYdocState), c => c.charCodeAt(0)))
    }
    return doc
  }, [])

  const provider = useMemo(() => new WebsocketProvider(
    WS_BASE,
    roomCode,
    ydoc,
    { params: { token: participant.session_token } }
  ), [ydoc, roomCode, participant.session_token])

  // Pending activity buffer + debounce timer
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

    let action: string
    let detail: string

    if (inserted && deletedChars) {
      action = 'replace'
      detail = `replaced ${deletedChars} char${deletedChars !== 1 ? 's' : ''} with "${truncate(inserted)}"`
    } else if (inserted) {
      action = 'insert'
      detail = `"${truncate(inserted)}"`
    } else {
      action = 'delete'
      detail = `deleted ${deletedChars} char${deletedChars !== 1 ? 's' : ''}`
    }

    try {
      await api.logActivity(roomCode, participant.session_token, action, detail)
    } catch {
      // non-critical, swallow
    }
  }

  useEffect(() => {
    provider.on('connection-close', (event: CloseEvent | null) => {
      if (event?.code === 4003) {
        localStorage.removeItem(`session_${roomCode}`)
        onKicked?.()
      }
    })
    provider.awareness.setLocalStateField('user', {
      name: participant.name,
      color: participant.color,
    })
    return () => {
      flushTimer.current && clearTimeout(flushTimer.current)
      flush()
      provider.destroy()
    }
  }, [provider, participant])

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ history: false }),
      Collaboration.configure({ document: ydoc }),
      CollaborationCursor.configure({
        provider,
        user: { name: participant.name, color: participant.color },
      }),
    ],
    editorProps: {
      attributes: { style: 'min-height: 400px; outline: none; padding: 16px; font-size: 16px; line-height: 1.7;' },
    },
    onUpdate({ transaction }) {
      // Skip remote Y.js sync updates — only log local user actions
      if (transaction.getMeta('y-sync$') || !transaction.docChanged) return

      for (const step of transaction.steps) {
        const json = (step as any).toJSON()
        if (json.stepType !== 'replace') continue

        const deletedSize: number = json.to - json.from

        // Extract inserted text from the slice content tree
        const insertedText = extractText(json.slice?.content ?? [])

        if (deletedSize > 0) pending.current.deletedChars += deletedSize
        if (insertedText) pending.current.inserted += insertedText
      }

      scheduleFlush()
    },
  })

  return (
    <div style={{ background: '#fff', borderRadius: 10, border: '1.5px solid #e5e7eb', overflow: 'hidden' }}>
      <EditorContent editor={editor} />
    </div>
  )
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
