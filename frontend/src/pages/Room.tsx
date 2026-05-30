import { useEffect, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import * as Y from 'yjs'
import { api } from '../api'
import type { Session } from '../types'
import Editor from '../components/Editor'
import ParticipantList from '../components/ParticipantList'
import ActionLog from '../components/ActionLog'
import QRGenerator from '../components/QRGenerator'

const s = {
  page: { minHeight: '100vh', background: '#f0f4ff', padding: 20 },
  header: { display: 'flex', alignItems: 'center', gap: 16, marginBottom: 20, background: '#fff', borderRadius: 12, padding: '12px 20px', boxShadow: '0 2px 8px #0001' },
  code: { fontWeight: 800, fontSize: 22, letterSpacing: 3, color: '#1e3a8a', background: '#eff6ff', padding: '4px 12px', borderRadius: 8 },
  name: { fontWeight: 600, fontSize: 15 },
  dot: (color: string): React.CSSProperties => ({ width: 12, height: 12, borderRadius: '50%', background: color, display: 'inline-block' }),
  layout: { display: 'grid', gridTemplateColumns: '1fr 280px', gap: 16, alignItems: 'start' },
  sidebar: { display: 'flex', flexDirection: 'column' as const, gap: 16 },
  panel: { background: '#fff', borderRadius: 12, padding: 16, boxShadow: '0 2px 8px #0001' },
  panelTitle: { fontWeight: 700, fontSize: 13, color: '#6b7280', textTransform: 'uppercase' as const, letterSpacing: 1, marginBottom: 12 },
  saveBtn: { width: '100%', padding: '8px 0', borderRadius: 8, border: 'none', background: '#2563eb', color: '#fff', fontWeight: 700, cursor: 'pointer', fontSize: 14 },
  tag: (isTeacher: boolean): React.CSSProperties => ({
    fontSize: 11, padding: '2px 8px', borderRadius: 10,
    background: isTeacher ? '#fef9c3' : '#dbeafe',
    color: isTeacher ? '#92400e' : '#1e40af',
    fontWeight: 600,
  }),
}

export default function Room() {
  const { code } = useParams<{ code: string }>()
  const nav = useNavigate()
  const [session, setSession] = useState<Session | null>(null)
  const [initialState, setInitialState] = useState<string | null | undefined>(undefined)
  const [saveMsg, setSaveMsg] = useState('')

  useEffect(() => {
    const raw = localStorage.getItem(`session_${code}`)
    if (!raw) { nav(`/join/${code}`); return }
    const s: Session = JSON.parse(raw)
    setSession(s)
    api.loadDocument(code!, s.participant.session_token)
      .then(r => setInitialState(r.ydoc_state))
      .catch(() => setInitialState(null))
  }, [code])

  async function handleSave() {
    if (!session) return
    // We need the current ydoc state — get it from the provider
    // For now we call save with empty state; the WS handler will provide the real state in phase 5
    // Here we encode what we have in localStorage/memory
    setSaveMsg('Saving…')
    try {
      const ydoc = new Y.Doc()
      const state = btoa(String.fromCharCode(...Y.encodeStateAsUpdate(ydoc)))
      await api.saveDocument(code!, session.participant.session_token, state)
      setSaveMsg('Saved!')
    } catch (e: any) {
      setSaveMsg(e.message)
    }
    setTimeout(() => setSaveMsg(''), 3000)
  }

  if (!session || initialState === undefined) {
    return <div style={{ padding: 40, textAlign: 'center', color: '#9ca3af' }}>Loading…</div>
  }

  const { participant } = session
  const isTeacher = participant.is_teacher

  return (
    <div style={s.page}>
      <div style={s.header}>
        <div style={s.code}>{code}</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1 }}>
          <span style={s.dot(participant.color)} />
          <span style={s.name}>{participant.name}</span>
          <span style={s.tag(isTeacher)}>{isTeacher ? '👑 Teacher' : 'Student'}</span>
        </div>
        {isTeacher && (
          <button
            style={{ padding: '6px 14px', borderRadius: 8, border: 'none', background: '#f3f4f6', cursor: 'pointer', fontSize: 13 }}
            onClick={() => { localStorage.removeItem(`session_${code}`); nav('/') }}
          >
            Leave
          </button>
        )}
      </div>

      <div style={s.layout}>
        <Editor
          roomCode={code!}
          participant={participant}
          initialYdocState={initialState}
          onKicked={() => nav(`/join/${code}?kicked=1`)}
        />

        <div style={s.sidebar}>
          {isTeacher && (
            <div style={s.panel}>
              <div style={s.panelTitle}>QR Code</div>
              <QRGenerator roomCode={code!} />
            </div>
          )}

          {isTeacher && (
            <div style={s.panel}>
              <div style={s.panelTitle}>Students</div>
              <ParticipantList roomCode={code!} token={participant.session_token} />
            </div>
          )}

          {isTeacher && (
            <div style={s.panel}>
              <div style={s.panelTitle}>Activity Log</div>
              <ActionLog roomCode={code!} token={participant.session_token} />
            </div>
          )}

          {isTeacher && (
            <div style={s.panel}>
              <button style={s.saveBtn} onClick={handleSave}>
                💾 Save Document
              </button>
              {saveMsg && <div style={{ fontSize: 12, color: '#6b7280', marginTop: 6, textAlign: 'center' }}>{saveMsg}</div>}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
