import { useEffect, useMemo } from 'react'
import { useEditor, EditorContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Collaboration from '@tiptap/extension-collaboration'
import CollaborationCursor from '@tiptap/extension-collaboration-cursor'
import * as Y from 'yjs'
import { WebsocketProvider } from 'y-websocket'
import type { Participant } from '../types'

interface Props {
  roomCode: string
  participant: Participant
  initialYdocState?: string | null
}

const WS_BASE = import.meta.env.VITE_WS_URL ?? `ws://${window.location.host}`

export default function Editor({ roomCode, participant, initialYdocState }: Props) {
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

  useEffect(() => {
    provider.awareness.setLocalStateField('user', {
      name: participant.name,
      color: participant.color,
    })
    return () => provider.destroy()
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
  })

  return (
    <div style={{ background: '#fff', borderRadius: 10, border: '1.5px solid #e5e7eb', overflow: 'hidden' }}>
      <EditorContent editor={editor} />
    </div>
  )
}
