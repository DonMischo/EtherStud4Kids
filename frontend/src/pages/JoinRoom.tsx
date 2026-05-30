import { useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { api } from '../api'

const s: Record<string, React.CSSProperties> = {
  page: { minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#f0f4ff' },
  card: { background: '#fff', borderRadius: 16, padding: 40, width: 380, boxShadow: '0 4px 24px #0001', textAlign: 'center' },
  title: { fontSize: 26, fontWeight: 700, marginBottom: 8, color: '#2563eb' },
  code: { fontSize: 36, fontWeight: 800, letterSpacing: 6, color: '#1e3a8a', margin: '16px 0' },
  label: { display: 'block', textAlign: 'left' as const, fontSize: 13, fontWeight: 600, color: '#374151', marginBottom: 4 },
  input: {
    width: '100%', padding: '12px 14px', borderRadius: 8, border: '1.5px solid #d1d5db',
    fontSize: 18, marginBottom: 20, outline: 'none', textAlign: 'center' as const,
  },
  btn: {
    width: '100%', padding: '14px 0', borderRadius: 8, border: 'none', background: '#2563eb',
    color: '#fff', fontWeight: 700, fontSize: 18, cursor: 'pointer',
  },
  err: { color: '#dc2626', fontSize: 13, marginBottom: 12 },
}

export default function JoinRoom() {
  const { code } = useParams<{ code: string }>()
  const nav = useNavigate()
  const [searchParams] = useSearchParams()
  const wasKicked = searchParams.get('kicked') === '1'
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleJoin() {
    if (!name.trim()) return setError('Enter your name')
    setLoading(true); setError('')
    try {
      const participant = await api.joinRoom(code!, name.trim())
      localStorage.setItem(`session_${code}`, JSON.stringify({ participant, room_code: code }))
      nav(`/room/${code}`)
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div style={s.page}>
      <div style={s.card}>
        <div style={s.title}>Join Room</div>
        <div style={s.code}>{code}</div>
        {wasKicked && <div style={{ ...s.err, background: '#fef2f2', padding: '8px 12px', borderRadius: 8, marginBottom: 12 }}>Du wurdest vom Lehrer gekickt.</div>}
        {error && <div style={s.err}>{error}</div>}
        <label style={s.label}>Your name</label>
        <input
          style={s.input}
          value={name}
          onChange={e => setName(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && handleJoin()}
          placeholder="Enter your name"
          autoFocus
        />
        <button style={s.btn} onClick={handleJoin} disabled={loading}>
          {loading ? 'Joining…' : 'Join'}
        </button>
      </div>
    </div>
  )
}
