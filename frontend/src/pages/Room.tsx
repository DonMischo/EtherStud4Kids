import { useEffect, useRef, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import * as Y from 'yjs'
import { api } from '../api'
import type { Session } from '../types'
import Editor, { type EditorHandle } from '../components/Editor'
import { htmlToLatex } from '../latexExport'
import ParticipantList from '../components/ParticipantList'
import ActionLog from '../components/ActionLog'
import QRGenerator from '../components/QRGenerator'
import ThemeToggle from '../components/ThemeToggle'

const s = {
  page: { minHeight: '100vh', background: 'var(--bg-page)', padding: 20 },
  header: { display: 'flex', alignItems: 'center', gap: 16, marginBottom: 20, background: 'var(--bg-card)', borderRadius: 12, padding: '12px 20px', boxShadow: '0 2px 8px var(--shadow)' },
  code: { fontWeight: 800, fontSize: 22, letterSpacing: 3, color: 'var(--accent-dark)', background: 'var(--accent-bg)', padding: '4px 12px', borderRadius: 8 },
  name: { fontWeight: 600, fontSize: 15, color: 'var(--text-primary)' },
  dot: (color: string): React.CSSProperties => ({ width: 12, height: 12, borderRadius: '50%', background: color, display: 'inline-block' }),
  layout: { display: 'grid', gridTemplateColumns: '1fr 280px', gap: 16, alignItems: 'start' },
  sidebar: { display: 'flex', flexDirection: 'column' as const, gap: 16 },
  panel: { background: 'var(--bg-card)', borderRadius: 12, padding: 16, boxShadow: '0 2px 8px var(--shadow)' },
  panelTitle: { fontWeight: 700, fontSize: 13, color: 'var(--text-muted)', textTransform: 'uppercase' as const, letterSpacing: 1, marginBottom: 12 },
  saveBtn: { width: '100%', padding: '8px 0', borderRadius: 8, border: 'none', background: 'var(--accent)', color: '#fff', fontWeight: 700, cursor: 'pointer', fontSize: 14 },
  pdfBtn: { width: '100%', padding: '8px 0', borderRadius: 8, border: '1px solid var(--border-input)', background: 'var(--bg-input)', color: 'var(--text-secondary)', fontWeight: 700, cursor: 'pointer', fontSize: 14 },
  tag: (isTeacher: boolean): React.CSSProperties => ({
    fontSize: 11, padding: '2px 8px', borderRadius: 10,
    background: isTeacher ? '#fef9c3' : 'var(--accent-light)',
    color: isTeacher ? '#92400e' : 'var(--accent-dark)',
    fontWeight: 600,
  }),
}

export default function Room() {
  const { code } = useParams<{ code: string }>()
  const nav = useNavigate()
  const [session, setSession] = useState<Session | null>(null)
  const [initialState, setInitialState] = useState<string | null | undefined>(undefined)
  const [saveMsg, setSaveMsg] = useState('')
  const [qrOpen, setQrOpen] = useState(false)
  const editorRef = useRef<EditorHandle>(null)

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

  function downloadPdf() {
    const html = editorRef.current?.getHTML() ?? ''
    const win = window.open('', '_blank')
    if (!win) return
    win.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Room ${code}</title><style>body{font-family:serif;font-size:16px;line-height:1.7;max-width:800px;margin:40px auto;padding:0 20px}img{max-width:100%}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ccc;padding:6px}h1,h2,h3,h4,h5,h6{break-after:avoid;page-break-after:avoid}@media print{@page{margin:20mm}}</style></head><body>${html}</body></html>`)
    win.document.close()
    win.focus()
    win.print()
  }

  function downloadLatex() {
    const html = editorRef.current?.getHTML() ?? ''
    const tex = htmlToLatex(html, code!)
    const blob = new Blob([tex], { type: 'text/plain' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `room-${code}.tex`
    a.click()
    URL.revokeObjectURL(url)
  }

  async function downloadLog() {
    if (!session) return
    try {
      const logs = await api.getLog(code!, session.participant.session_token)
      const rows = [
        ['Time', 'Participant', 'Action', 'Detail'],
        ...logs.map(l => [
          new Date(l.timestamp).toLocaleString(),
          l.participant_name,
          l.action,
          l.detail ?? '',
        ]),
      ]
      const csv = rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')
      const blob = new Blob([csv], { type: 'text/csv' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `room-${code}-log.csv`
      a.click()
      URL.revokeObjectURL(url)
    } catch {}
  }

  if (!session || initialState === undefined) {
    return <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-muted)' }}>Loading…</div>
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
        <ThemeToggle />
        <button
          style={{ padding: '6px 14px', borderRadius: 8, border: 'none', background: 'var(--bg-subtle)', color: 'var(--text-secondary)', cursor: 'pointer', fontSize: 13 }}
          onClick={() => { localStorage.removeItem(`session_${code}`); nav('/') }}
        >
          Leave
        </button>
      </div>

      <div style={{ ...s.layout, gridTemplateColumns: isTeacher ? '1fr 280px' : '1fr' }}>
        <Editor
          ref={editorRef}
          roomCode={code!}
          participant={participant}
          initialYdocState={initialState}
          onKicked={() => nav(`/join/${code}?kicked=1`)}
        />

        <div style={s.sidebar}>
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
              <button style={s.saveBtn} onClick={handleSave}>💾 Save Document</button>
              {saveMsg && <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6, textAlign: 'center' }}>{saveMsg}</div>}
              <button style={{ ...s.pdfBtn, marginTop: 8 }} onClick={downloadPdf}>🖨️ Download as PDF</button>
              <button style={{ ...s.pdfBtn, marginTop: 8 }} onClick={downloadLatex}>📄 Download as LaTeX</button>
              <button style={{ ...s.pdfBtn, marginTop: 8 }} onClick={downloadLog}>📋 Download Log</button>
            </div>
          )}
        </div>
      </div>
      {isTeacher && (
        <div style={{ position: 'fixed', top: 16, right: 16, zIndex: 1000 }}>
          <button
            onClick={() => setQrOpen(o => !o)}
            style={{ display: 'block', marginLeft: 'auto', padding: '6px 12px', borderRadius: 8, border: '1px solid var(--border-input)', background: 'var(--bg-card)', color: 'var(--text-primary)', cursor: 'pointer', fontSize: 13, fontWeight: 600, boxShadow: '0 2px 8px var(--shadow)' }}
          >
            {qrOpen ? '✕ Close QR' : '⬛ QR Code'}
          </button>
          {qrOpen && (
            <div style={{ marginTop: 8, background: 'var(--bg-card)', borderRadius: 12, padding: 16, boxShadow: '0 4px 20px var(--shadow)', border: '1px solid var(--border-input)' }}>
              <QRGenerator roomCode={code!} />
            </div>
          )}
        </div>
      )}
    </div>
  )
}
