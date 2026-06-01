import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api'
import ThemeToggle from '../components/ThemeToggle'

const s = {
  page: { minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg-page)' },
  card: { background: 'var(--bg-card)', borderRadius: 16, padding: 40, width: 420, boxShadow: '0 4px 24px var(--shadow)' },
  title: { fontSize: 30, fontWeight: 800, marginBottom: 4, color: 'var(--accent)' },
  sub: { color: 'var(--text-muted)', marginBottom: 32, fontSize: 14 },
  tabs: { display: 'flex', gap: 8, marginBottom: 28 },
  tab: (active: boolean): React.CSSProperties => ({
    flex: 1, padding: '9px 0', borderRadius: 8, border: 'none', cursor: 'pointer',
    background: active ? 'var(--accent)' : 'var(--border)',
    color: active ? '#fff' : 'var(--text-secondary)',
    fontWeight: 600, fontSize: 14,
  }),
  label: { display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 5 },
  input: {
    width: '100%', padding: '10px 12px', borderRadius: 8,
    border: '1.5px solid var(--border-input)', fontSize: 15, marginBottom: 16,
    outline: 'none', boxSizing: 'border-box' as const,
    background: 'var(--bg-input)', color: 'var(--text-primary)',
  },
  btn: {
    width: '100%', padding: '12px 0', borderRadius: 8, border: 'none',
    background: 'var(--accent)', color: '#fff', fontWeight: 700, fontSize: 16, cursor: 'pointer',
  },
  err: { color: '#dc2626', fontSize: 13, marginBottom: 14, padding: '8px 12px', background: '#fef2f2', borderRadius: 8 },
  hint: { fontSize: 12, color: 'var(--text-disabled)', marginTop: 16, textAlign: 'center' as const },
}

export default function Home() {
  const nav = useNavigate()
  const [tab, setTab] = useState<'create' | 'login'>('create')

  const [name, setName] = useState('')
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')

  const [code, setCode] = useState('')
  const [loginPw, setLoginPw] = useState('')

  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleCreate() {
    if (!name.trim()) return setError('Bitte Namen eingeben')
    if (!pw) return setError('Bitte Passwort eingeben')
    if (pw !== pw2) return setError('Passwörter stimmen nicht überein')
    setLoading(true); setError('')
    try {
      const room = await api.createRoom(name.trim(), pw)
      const teacher = await api.teacherLogin(room.code, pw)
      localStorage.setItem(`session_${room.code}`, JSON.stringify({ participant: teacher, room_code: room.code }))
      nav(`/room/${room.code}`)
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  async function handleLogin() {
    if (!code.trim()) return setError('Bitte Raumcode eingeben')
    if (!loginPw) return setError('Bitte Passwort eingeben')
    setLoading(true); setError('')
    try {
      const c = code.trim().toUpperCase()
      const teacher = await api.teacherLogin(c, loginPw)
      localStorage.setItem(`session_${c}`, JSON.stringify({ participant: teacher, room_code: c }))
      nav(`/room/${c}`)
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div style={s.page}>
      <div style={{ position: 'fixed', top: 16, right: 16 }}><ThemeToggle /></div>
      <div style={s.card}>
        <div style={s.title}>EtherStud4Kids</div>
        <div style={s.sub}>Kollaborativer Editor für den Unterricht</div>

        <div style={s.tabs}>
          <button style={s.tab(tab === 'create')} onClick={() => { setTab('create'); setError('') }}>
            Raum erstellen
          </button>
          <button style={s.tab(tab === 'login')} onClick={() => { setTab('login'); setError('') }}>
            Anmelden
          </button>
        </div>

        {error && <div style={s.err}>{error}</div>}

        {tab === 'create' ? (
          <>
            <label style={s.label}>Dein Name (Lehrkraft)</label>
            <input style={s.input} value={name} onChange={e => setName(e.target.value)} placeholder="Frau Müller" autoFocus />
            <label style={s.label}>Raumpasswort</label>
            <input style={s.input} type="password" value={pw} onChange={e => setPw(e.target.value)} placeholder="Schüler sehen das nicht" />
            <label style={s.label}>Passwort bestätigen</label>
            <input
              style={s.input} type="password" value={pw2}
              onChange={e => setPw2(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleCreate()}
            />
            <button style={s.btn} onClick={handleCreate} disabled={loading}>
              {loading ? 'Wird erstellt…' : 'Raum erstellen'}
            </button>
            <div style={s.hint}>Schüler brauchen nur den Raumcode — kein Passwort</div>
          </>
        ) : (
          <>
            <label style={s.label}>Raumcode</label>
            <input
              style={{ ...s.input, textTransform: 'uppercase' as const, letterSpacing: 3, fontSize: 20, fontWeight: 700 }}
              value={code} onChange={e => setCode(e.target.value.toUpperCase())}
              placeholder="ABC123" maxLength={6} autoFocus
            />
            <label style={s.label}>Passwort</label>
            <input
              style={s.input} type="password" value={loginPw}
              onChange={e => setLoginPw(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleLogin()}
            />
            <button style={s.btn} onClick={handleLogin} disabled={loading}>
              {loading ? 'Wird angemeldet…' : 'Als Lehrkraft anmelden'}
            </button>
            <div style={s.hint}>Schüler gehen direkt auf den Join-Link oder scannen den QR-Code</div>
          </>
        )}
      </div>
    </div>
  )
}
