import { useEffect, useRef, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { api } from '../api'
import type { RoomMode, Session } from '../types'
import { useTurns } from '../useTurns'
import Editor, { type EditorHandle } from '../components/Editor'
import { htmlToLatex } from '../latexExport'
import { htmlToDocx } from '../docxExport'
import { htmlToOdt } from '../odtExport'
import ParticipantList from '../components/ParticipantList'
import ActionLog from '../components/ActionLog'
import QRGenerator from '../components/QRGenerator'
import ThemeToggle from '../components/ThemeToggle'

const ROOMS_KEY = 'es4k_rooms'

function updateStoredPermanent(code: string, is_permanent: boolean) {
  try {
    const rooms = JSON.parse(localStorage.getItem(ROOMS_KEY) ?? '[]')
    const updated = rooms.map((r: any) => r.code === code ? { ...r, is_permanent } : r)
    localStorage.setItem(ROOMS_KEY, JSON.stringify(updated))
  } catch {}
}

function getStoredPermanent(code: string): boolean | null {
  try {
    const rooms = JSON.parse(localStorage.getItem(ROOMS_KEY) ?? '[]')
    const found = rooms.find((r: any) => r.code === code)
    return found ? found.is_permanent : null
  } catch { return null }
}

const s = {
  page: { minHeight: '100vh', background: 'var(--bg-page)', padding: 20 },
  header: {
    display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20,
    background: 'var(--bg-card)', borderRadius: 12, padding: '10px 16px',
    boxShadow: '0 2px 8px var(--shadow)',
  },
  code: {
    fontWeight: 800, fontSize: 20, letterSpacing: 3, color: 'var(--accent-dark)',
    background: 'var(--accent-bg)', padding: '4px 12px', borderRadius: 8,
  },
  dot: (color: string): React.CSSProperties => ({
    width: 11, height: 11, borderRadius: '50%', background: color, display: 'inline-block', flexShrink: 0,
  }),
  tag: (isTeacher: boolean): React.CSSProperties => ({
    fontSize: 11, padding: '2px 7px', borderRadius: 10,
    background: isTeacher ? '#fef9c3' : 'var(--accent-light)',
    color: isTeacher ? '#92400e' : 'var(--accent-dark)', fontWeight: 600,
  }),
  panel: {
    background: 'var(--bg-card)', borderRadius: 12,
    boxShadow: '0 2px 8px var(--shadow)', overflow: 'hidden',
  },
  panelHeader: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    padding: '10px 14px', cursor: 'pointer', userSelect: 'none' as const,
    borderBottom: '1px solid var(--border)',
  },
  panelTitle: {
    fontWeight: 700, fontSize: 12, color: 'var(--text-muted)',
    textTransform: 'uppercase' as const, letterSpacing: 1,
  },
  saveBtn: {
    width: '100%', padding: '8px 0', borderRadius: 8, border: 'none',
    background: 'var(--accent)', color: '#fff', fontWeight: 700, cursor: 'pointer', fontSize: 14,
  },
  outlineBtn: {
    width: '100%', padding: '7px 0', borderRadius: 8,
    border: '1px solid var(--border-input)', background: 'var(--bg-input)',
    color: 'var(--text-secondary)', fontWeight: 600, cursor: 'pointer', fontSize: 13,
  },
}

function CollapsePanel({ title, defaultOpen = true, children }: {
  title: string; defaultOpen?: boolean; children: React.ReactNode
}) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <div style={s.panel}>
      <div style={s.panelHeader} onClick={() => setOpen(o => !o)}>
        <span style={s.panelTitle}>{title}</span>
        <span style={{ fontSize: 11, color: 'var(--text-disabled)' }}>{open ? '▲' : '▼'}</span>
      </div>
      {open && <div style={{ padding: 14 }}>{children}</div>}
    </div>
  )
}

export default function Room() {
  const { code } = useParams<{ code: string }>()
  const nav = useNavigate()
  const [session, setSession] = useState<Session | null>(null)
  const [initialState, setInitialState] = useState<string | null | undefined>(undefined)
  const [saveMsg, setSaveMsg] = useState('')
  const [qrOpen, setQrOpen] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [qrAnchor, setQrAnchor] = useState<{ top: number; right: number } | null>(null)
  const [isPermanent, setIsPermanent] = useState<boolean>(true)
  const [roomCode, setRoomCode] = useState<string | null>(null) // canonical code for API calls
  const [mode, setMode] = useState<RoomMode | null>(null)
  const editorRef = useRef<EditorHandle>(null)
  const turns = useTurns(code!, session?.participant.session_token, mode === 'wortstaffel')

  useEffect(() => {
    const raw = localStorage.getItem(`session_${code}`)
    if (!raw) { nav(`/join/${code}`); return }
    const s: Session = JSON.parse(raw)
    setSession(s)
    api.loadDocument(code!, s.participant.session_token)
      .then(r => setInitialState(r.ydoc_state))
      .catch(() => setInitialState(null))
    // Fetch room to get canonical code + is_permanent
    api.getRoom(code!).then(room => {
      setRoomCode(room.code)
      setMode(room.mode)
      const stored = getStoredPermanent(room.code)
      setIsPermanent(stored !== null ? stored : room.is_permanent)
    }).catch(() => {
      setRoomCode(code!)
      setMode('free')
      const stored = getStoredPermanent(code!)
      setIsPermanent(stored !== null ? stored : true)
    })
  }, [code])

  async function handleSave() {
    if (!session || !editorRef.current) return
    setSaveMsg('Saving…')
    try {
      const state = editorRef.current.getYdocState()
      await api.saveDocument(code!, session.participant.session_token, state)
      setSaveMsg('Saved!')
    } catch (e: any) { setSaveMsg(e.message) }
    setTimeout(() => setSaveMsg(''), 3000)
  }

  async function togglePermanent() {
    if (!session || !roomCode) return
    const next = !isPermanent
    if (!next && !confirm('Temporär: Raum wird gelöscht sobald er leer ist. Fortfahren?')) return
    try {
      await api.patchRoom(code!, session.participant.session_token, { is_permanent: next })
      setIsPermanent(next)
      updateStoredPermanent(roomCode, next)
    } catch (e: any) { alert('Fehler: ' + e.message) }
  }

  async function changeMode(next: RoomMode) {
    if (!session) return
    try {
      await api.patchRoom(code!, session.participant.session_token, { mode: next })
      setMode(next)
    } catch (e: any) { alert('Fehler: ' + e.message) }
  }

  function openQR(e: React.MouseEvent<HTMLButtonElement>) {
    if (qrOpen) { setQrOpen(false); return }
    const rect = e.currentTarget.getBoundingClientRect()
    setQrAnchor({ top: rect.bottom + 8, right: window.innerWidth - rect.right })
    setQrOpen(true)
  }

  function downloadFile(blob: Blob, filename: string) {
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: filename })
    a.click(); URL.revokeObjectURL(a.href)
  }

  function downloadMarkdown() {
    const md = editorRef.current?.getMarkdown() ?? ''
    downloadFile(new Blob([md], { type: 'text/markdown' }), `room-${code}.md`)
  }

  async function downloadDocx() {
    const html = editorRef.current?.getHTML() ?? ''
    const blob = await htmlToDocx(html, `room-${code}`)
    downloadFile(blob, `room-${code}.docx`)
  }

  async function downloadOdt() {
    const html = editorRef.current?.getHTML() ?? ''
    const blob = await htmlToOdt(html)
    downloadFile(blob, `room-${code}.odt`)
  }

  async function downloadPdf() {
    const html = editorRef.current?.getHTML() ?? ''
    const win = window.open('', '_blank')
    if (!win) return
    win.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Room ${code}</title><style>body{font-family:serif;font-size:16px;line-height:1.7;max-width:800px;margin:40px auto;padding:0 20px}img{max-width:100%}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ccc;padding:6px}h1,h2,h3,h4,h5,h6{break-after:avoid;page-break-after:avoid}@media print{@page{margin:20mm}}</style></head><body>${html}</body></html>`)
    win.document.close(); win.focus()
    // Uploaded images are loaded from the server; print only once they are there.
    await Promise.all(Array.from(win.document.images, img => img.decode().catch(() => {})))
    win.print()
  }

  function downloadLatex() {
    const html = editorRef.current?.getHTML() ?? ''
    const tex = htmlToLatex(html, code!)
    downloadFile(new Blob([tex], { type: 'text/plain' }), `room-${code}.tex`)
  }

  async function downloadLog() {
    if (!session) return
    try {
      const logs = await api.getLog(code!, session.participant.session_token)
      const rows = [['Time', 'Participant', 'Action', 'Detail'],
        ...logs.map(l => [new Date(l.timestamp).toLocaleString(), l.participant_name, l.action, l.detail ?? ''])]
      const csv = rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')
      const blob = new Blob([csv], { type: 'text/csv' })
      const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `room-${code}-log.csv` })
      a.click(); URL.revokeObjectURL(a.href)
    } catch {}
  }

  if (!session || initialState === undefined || mode === null) {
    return <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-muted)' }}>Loading…</div>
  }

  const { participant } = session
  const isTeacher = participant.is_teacher
  const myTurn = turns.current === participant.id

  return (
    <div style={s.page}>
      {/* Header */}
      <div style={s.header}>
        <div style={s.code}>{code}</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 }}>
          <span style={s.dot(participant.color)} />
          <span style={{ fontWeight: 600, fontSize: 14, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {participant.name}
          </span>
          <span style={s.tag(isTeacher)}>{isTeacher ? '👑 Teacher' : 'Student'}</span>
        </div>

        {/* Permanent toggle — teachers only */}
        {isTeacher && (
          <button onClick={togglePermanent} title={isPermanent ? 'Permanent — klick für temporär' : 'Temporär — klick für permanent'} style={{
            fontSize: 11, fontWeight: 600, padding: '3px 10px', borderRadius: 99,
            border: 'none', cursor: 'pointer', flexShrink: 0,
            background: isPermanent ? '#dcfce7' : '#fef9c3',
            color: isPermanent ? '#15803d' : '#a16207',
          }}>
            {isPermanent ? 'permanent' : 'temporär'}
          </button>
        )}

        <ThemeToggle />
        <button
          style={{ padding: '5px 12px', borderRadius: 8, border: 'none', background: 'var(--bg-subtle)', color: 'var(--text-secondary)', cursor: 'pointer', fontSize: 13, flexShrink: 0 }}
          onClick={() => { localStorage.removeItem(`session_${code}`); nav('/') }}
        >
          Leave
        </button>
      </div>

      {/* Body */}
      <div style={{ display: 'grid', gridTemplateColumns: isTeacher ? '1fr 270px' : '1fr', gap: 16, alignItems: 'start' }}>
        <div style={{ minWidth: 0 }}>
          {mode === 'wortstaffel' && !isTeacher && (
            <div style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10,
              padding: '10px 16px', marginBottom: 12, borderRadius: 10, fontSize: 14,
              background: myTurn ? '#dcfce7' : 'var(--bg-card)', color: myTurn ? '#15803d' : 'var(--text-muted)',
            }}>
              {myTurn ? <strong>✍️ Du bist dran!</strong> : '⏳ Bitte warten, bis du dran bist.'}
              {myTurn && (
                <button
                  style={{ padding: '5px 14px', borderRadius: 8, border: 'none', background: '#16a34a', color: '#fff', fontWeight: 700, cursor: 'pointer' }}
                  onClick={() => turns.send({ action: 'next_turn' })}
                >Fertig →</button>
              )}
            </div>
          )}
          <Editor
            ref={editorRef}
            roomCode={code!}
            participant={participant}
            initialYdocState={initialState}
            mode={mode}
            readOnly={mode === 'wortstaffel' && !isTeacher && !myTurn}
            onSessionEnded={kicked => nav(`/join/${code}${kicked ? '?kicked=1' : ''}`)}
            onModeChange={setMode}
          />
        </div>

        {isTeacher && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, position: 'sticky', top: 20, alignSelf: 'start' }}>
            {/* QR + Save panel */}
            <div style={{ ...s.panel }}>
              <div style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <button ref={undefined} onClick={openQR} style={{
                  ...s.outlineBtn,
                  background: qrOpen ? 'var(--accent-light)' : 'var(--bg-input)',
                  color: qrOpen ? 'var(--accent)' : 'var(--text-secondary)',
                }}>
                  {qrOpen ? '✕ QR schließen' : '⬛ QR Code anzeigen'}
                </button>
                <button style={s.saveBtn} onClick={handleSave}>💾 Speichern</button>
                {saveMsg && <div style={{ fontSize: 12, color: 'var(--text-muted)', textAlign: 'center' }}>{saveMsg}</div>}

                {/* Export sub-menu */}
                <button
                  style={{ ...s.outlineBtn, display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 14, paddingRight: 14 }}
                  onClick={() => setExportOpen(o => !o)}
                >
                  <span>📤 Exportieren</span>
                  <span style={{ fontSize: 10, color: 'var(--text-disabled)' }}>{exportOpen ? '▲' : '▼'}</span>
                </button>
                {exportOpen && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5, paddingLeft: 8 }}>
                    <button style={s.outlineBtn} onClick={downloadMarkdown}>📝 Markdown (.md)</button>
                    <button style={s.outlineBtn} onClick={downloadDocx}>📄 Word (.docx)</button>
                    <button style={s.outlineBtn} onClick={downloadOdt}>📋 ODT (.odt)</button>
                    <button style={s.outlineBtn} onClick={downloadPdf}>🖨️ PDF</button>
                    <button style={s.outlineBtn} onClick={downloadLatex}>📐 LaTeX (.tex)</button>
                    <button style={s.outlineBtn} onClick={downloadLog}>📊 Log (.csv)</button>
                  </div>
                )}
              </div>
            </div>

            <CollapsePanel title="Schreibmodus" defaultOpen={true}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {([
                  ['free', '✍️ Frei', 'Alle schreiben gleichzeitig'],
                  ['wortstaffel', '🔄 Wortstaffel', 'Reihum: eine Person schreibt'],
                ] as const).map(([value, label, hint]) => (
                  <button key={value} title={hint} onClick={() => changeMode(value)} style={{
                    ...s.outlineBtn,
                    background: mode === value ? 'var(--accent-light)' : 'var(--bg-input)',
                    color: mode === value ? 'var(--accent)' : 'var(--text-secondary)',
                  }}>{label}</button>
                ))}
                {mode === 'wortstaffel' && (
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button style={{ ...s.saveBtn, flex: 1 }} onClick={() => turns.send({ action: 'next_turn' })}>▶ Nächste</button>
                    <button style={{ ...s.outlineBtn, width: 40 }} title="Niemand ist dran" onClick={() => turns.send({ action: 'clear_turn' })}>✕</button>
                  </div>
                )}
              </div>
            </CollapsePanel>

            <CollapsePanel title="Schüler" defaultOpen={true}>
              <ParticipantList
                roomCode={code!} token={participant.session_token}
                turn={mode === 'wortstaffel' ? {
                  current: turns.current,
                  onSet: id => turns.send({ action: 'set_turn', participant_id: id }),
                } : undefined}
              />
            </CollapsePanel>

            <CollapsePanel title="Aktivitätslog" defaultOpen={false}>
              <ActionLog roomCode={code!} token={participant.session_token} />
            </CollapsePanel>
          </div>
        )}
      </div>

      {/* Floating QR panel anchored to button */}
      {isTeacher && qrOpen && qrAnchor && (
        <>
          {/* Backdrop to close on outside click */}
          <div
            style={{ position: 'fixed', inset: 0, zIndex: 999 }}
            onClick={() => setQrOpen(false)}
          />
          <div style={{
            position: 'fixed',
            top: qrAnchor.top,
            right: qrAnchor.right,
            zIndex: 1000,
            background: 'var(--bg-card)',
            borderRadius: 14,
            padding: 16,
            boxShadow: '0 8px 32px var(--shadow)',
            border: '1px solid var(--border-input)',
            minWidth: 240,
          }}>
            <QRGenerator roomCode={code!} />
          </div>
        </>
      )}
    </div>
  )
}
