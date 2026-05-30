import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api'

const s: Record<string, React.CSSProperties> = {
  page: { minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#f0f4ff' },
  card: { background: '#fff', borderRadius: 16, padding: 40, width: 400, boxShadow: '0 4px 24px #0001' },
  title: { fontSize: 28, fontWeight: 700, marginBottom: 8, color: '#2563eb' },
  sub: { color: '#666', marginBottom: 32, fontSize: 14 },
  tabs: { display: 'flex', gap: 8, marginBottom: 24 },
  tab: (active: boolean): React.CSSProperties => ({
    flex: 1, padding: '8px 0', borderRadius: 8, border: 'none', cursor: 'pointer',
    background: active ? '#2563eb' : '#e5e7eb', color: active ? '#fff' : '#374151',
    fontWeight: 600, fontSize: 14,
  }),
  label: { display: 'block', fontSize: 13, fontWeight: 600, color: '#374151', marginBottom: 4 },
  input: {
    width: '100%', padding: '10px 12px', borderRadius: 8, border: '1.5px solid #d1d5db',
    fontSize: 15, marginBottom: 16, outline: 'none',
  },
  btn: {
    width: '100%', padding: '12px 0', borderRadius: 8, border: 'none', background: '#2563eb',
    color: '#fff', fontWeight: 700, fontSize: 16, cursor: 'pointer',
  },
  err: { color: '#dc2626', fontSize: 13, marginBottom: 12 },
  divider: { textAlign: 'center' as const, color: '#9ca3af', fontSize: 13, margin: '16px 0' },
}

export default function Home() {
  const nav = useNavigate()
  const [tab, setTab] = useState<'create' | 'rejoin'>('create')
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [rejoinPw, setRejoinPw] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleCreate() {
    if (!name.trim() || !password.trim()) return setError('Fill in all fields')
    setLoading(true); setError('')
    try {
      const room = await api.createRoom(name.trim(), password)
      const teacher = await api.teacherLogin(room.code, password)
      sessionStorage.setItem(`session_${room.code}`, JSON.stringify({ participant: teacher, room_code: room.code }))
      nav(`/room/${room.code}`)
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  async function handleRejoin() {
    if (!code.trim() || !rejoinPw.trim()) return setError('Fill in all fields')
    setLoading(true); setError('')
    try {
      const teacher = await api.teacherLogin(code.trim().toUpperCase(), rejoinPw)
      sessionStorage.setItem(`session_${code.toUpperCase()}`, JSON.stringify({ participant: teacher, room_code: code.toUpperCase() }))
      nav(`/room/${code.trim().toUpperCase()}`)
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div style={s.page}>
      <div style={s.card}>
        <div style={s.title}>EtherStud4Kids</div>
        <div style={s.sub}>Collaborative editor for classrooms</div>
        <div style={s.tabs}>
          <button style={s.tab(tab === 'create')} onClick={() => setTab('create')}>Create Room</button>
          <button style={s.tab(tab === 'rejoin')} onClick={() => setTab('rejoin')}>Rejoin Room</button>
        </div>

        {error && <div style={s.err}>{error}</div>}

        {tab === 'create' ? (
          <>
            <label style={s.label}>Your name (teacher)</label>
            <input style={s.input} value={name} onChange={e => setName(e.target.value)} placeholder="Ms. Smith" />
            <label style={s.label}>Room password</label>
            <input style={s.input} type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="Students won't see this" />
            <button style={s.btn} onClick={handleCreate} disabled={loading}>
              {loading ? 'Creating…' : 'Create Room'}
            </button>
          </>
        ) : (
          <>
            <label style={s.label}>Room code</label>
            <input style={s.input} value={code} onChange={e => setCode(e.target.value)} placeholder="ABC123" />
            <label style={s.label}>Room password</label>
            <input style={s.input} type="password" value={rejoinPw} onChange={e => setRejoinPw(e.target.value)} />
            <button style={s.btn} onClick={handleRejoin} disabled={loading}>
              {loading ? 'Joining…' : 'Enter Room'}
            </button>
          </>
        )}
      </div>
    </div>
  )
}
