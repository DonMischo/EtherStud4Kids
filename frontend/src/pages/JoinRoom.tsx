import { useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { api } from '../api'
import ThemeToggle from '../components/ThemeToggle'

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
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg-page)' }}>
      <div style={{ position: 'fixed', top: 16, right: 16 }}><ThemeToggle /></div>
      <div style={{ background: 'var(--bg-card)', borderRadius: 16, padding: 40, width: 380, boxShadow: '0 4px 24px var(--shadow)', textAlign: 'center' }}>
        <div style={{ fontSize: 26, fontWeight: 700, marginBottom: 8, color: 'var(--accent)' }}>Join Room</div>
        <div style={{ fontSize: 36, fontWeight: 800, letterSpacing: 6, color: 'var(--accent-dark)', margin: '16px 0' }}>{code}</div>
        {wasKicked && (
          <div style={{ color: '#dc2626', fontSize: 13, background: '#fef2f2', padding: '8px 12px', borderRadius: 8, marginBottom: 12 }}>
            Du wurdest vom Lehrer gekickt.
          </div>
        )}
        {error && <div style={{ color: '#dc2626', fontSize: 13, marginBottom: 12 }}>{error}</div>}
        <label style={{ display: 'block', textAlign: 'left', fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 4 }}>
          Your name
        </label>
        <input
          style={{
            width: '100%', padding: '12px 14px', borderRadius: 8,
            border: '1.5px solid var(--border-input)', fontSize: 18, marginBottom: 20,
            outline: 'none', textAlign: 'center',
            background: 'var(--bg-input)', color: 'var(--text-primary)',
          }}
          value={name}
          onChange={e => setName(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && handleJoin()}
          placeholder="Enter your name"
          autoFocus
        />
        <button
          style={{ width: '100%', padding: '14px 0', borderRadius: 8, border: 'none', background: 'var(--accent)', color: '#fff', fontWeight: 700, fontSize: 18, cursor: 'pointer' }}
          onClick={handleJoin} disabled={loading}
        >
          {loading ? 'Joining…' : 'Join'}
        </button>
      </div>
    </div>
  )
}
