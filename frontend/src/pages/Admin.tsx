import { useState, useEffect } from 'react'
import { api } from '../api'
import type { Room } from '../types'
import ThemeToggle from '../components/ThemeToggle'

const TOKEN_KEY = 'es4k_admin_token'

const s = {
  page: { minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg-page)', padding: 24 },
  card: { background: 'var(--bg-card)', borderRadius: 16, padding: 40, width: 460, boxShadow: '0 4px 24px var(--shadow)' },
  title: { fontSize: 26, fontWeight: 800, marginBottom: 24, color: 'var(--accent)' },
  label: { display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 5 },
  input: {
    width: '100%', padding: '10px 12px', borderRadius: 8,
    border: '1.5px solid var(--border-input)', fontSize: 15, marginBottom: 14,
    outline: 'none', boxSizing: 'border-box' as const,
    background: 'var(--bg-input)', color: 'var(--text-primary)',
  },
  btn: {
    width: '100%', padding: '11px 0', borderRadius: 8, border: 'none',
    background: 'var(--accent)', color: '#fff', fontWeight: 700, fontSize: 15, cursor: 'pointer',
  },
  err: { color: '#dc2626', fontSize: 13, marginBottom: 12, padding: '8px 12px', background: '#fef2f2', borderRadius: 8 },
}

export default function Admin() {
  const [status, setStatus] = useState<'loading' | 'setup' | 'login' | 'dashboard'>('loading')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [token, setToken] = useState<string | null>(sessionStorage.getItem(TOKEN_KEY))
  const [rooms, setRooms] = useState<Room[]>([])

  useEffect(() => {
    if (token) {
      setStatus('dashboard')
      fetchRooms(token)
      return
    }
    api.admin.status()
      .then(s => setStatus(s.exists ? 'login' : 'setup'))
      .catch(() => setStatus('login'))
  }, [])

  async function fetchRooms(t: string) {
    try {
      setRooms(await api.admin.rooms(t))
    } catch (e: any) {
      if (e.message?.includes('401')) {
        sessionStorage.removeItem(TOKEN_KEY)
        setToken(null)
        setStatus('login')
      }
    }
  }

  async function handleAuth() {
    if (!username.trim() || !password) return setError('Bitte alle Felder ausfüllen')
    setLoading(true); setError('')
    try {
      const fn = status === 'setup' ? api.admin.setup : api.admin.login
      const { token: t } = await fn(username.trim(), password)
      sessionStorage.setItem(TOKEN_KEY, t)
      setToken(t)
      setStatus('dashboard')
      fetchRooms(t)
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  async function handleDelete(code: string) {
    if (!token) return
    if (!confirm(`Raum ${code} wirklich löschen? Alle Daten gehen verloren.`)) return
    try {
      await api.admin.deleteRoom(code, token)
      setRooms(r => r.filter(x => x.code !== code))
    } catch (e: any) {
      alert('Fehler: ' + e.message)
    }
  }

  function logout() {
    sessionStorage.removeItem(TOKEN_KEY)
    setToken(null)
    setStatus('login')
    setRooms([])
  }

  if (status === 'loading') {
    return (
      <div style={s.page}>
        <div style={{ color: 'var(--text-muted)' }}>Lade…</div>
      </div>
    )
  }

  if (status === 'dashboard') {
    return (
      <div style={{ minHeight: '100vh', background: 'var(--bg-page)', padding: 32 }}>
        <div style={{ position: 'fixed', top: 16, right: 16, display: 'flex', gap: 12, alignItems: 'center' }}>
          <ThemeToggle />
          <button onClick={logout} style={{ fontSize: 13, color: 'var(--text-secondary)', background: 'none', border: 'none', cursor: 'pointer' }}>
            Abmelden
          </button>
        </div>
        <div style={{ maxWidth: 800, margin: '0 auto' }}>
          <h1 style={{ fontSize: 24, fontWeight: 800, color: 'var(--accent)', marginBottom: 24 }}>Admin – Räume</h1>
          <button
            onClick={() => token && fetchRooms(token)}
            style={{ fontSize: 13, marginBottom: 20, padding: '6px 14px', borderRadius: 8, border: '1.5px solid var(--border)', background: 'none', cursor: 'pointer', color: 'var(--text-primary)' }}
          >
            Aktualisieren
          </button>
          {rooms.length === 0 ? (
            <div style={{ color: 'var(--text-muted)', fontSize: 14 }}>Keine Räume vorhanden.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {rooms.map(room => (
                <div key={room.code} style={{
                  background: 'var(--bg-card)', borderRadius: 12, padding: '14px 18px',
                  border: '1.5px solid var(--border)', display: 'flex', alignItems: 'center', gap: 16,
                }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 700, fontSize: 16 }}>
                      {room.room_name ? `${room.room_name}` : room.code}
                      {room.room_name && <span style={{ fontSize: 12, color: 'var(--text-disabled)', marginLeft: 8 }}>{room.code}</span>}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                      {room.teacher_name} · erstellt {new Date(room.created_at).toLocaleDateString('de')}
                    </div>
                  </div>
                  <span style={{
                    fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 99,
                    background: room.is_permanent ? '#dcfce7' : '#fef9c3',
                    color: room.is_permanent ? '#15803d' : '#a16207',
                  }}>
                    {room.is_permanent ? 'permanent' : 'temporär'}
                  </span>
                  <button
                    onClick={() => handleDelete(room.code)}
                    style={{ padding: '6px 14px', borderRadius: 8, border: 'none', background: '#fef2f2', color: '#dc2626', fontWeight: 600, fontSize: 13, cursor: 'pointer' }}
                  >
                    Löschen
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    )
  }

  return (
    <div style={s.page}>
      <div style={{ position: 'fixed', top: 16, right: 16 }}><ThemeToggle /></div>
      <div style={s.card}>
        <div style={s.title}>
          {status === 'setup' ? 'Admin einrichten' : 'Admin Login'}
        </div>
        {status === 'setup' && (
          <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 20, padding: '10px 12px', background: 'var(--bg-page)', borderRadius: 8 }}>
            Kein Admin-Konto vorhanden. Erstelle jetzt ein Konto.
          </div>
        )}
        {error && <div style={s.err}>{error}</div>}
        <label style={s.label}>Benutzername</label>
        <input style={s.input} value={username} onChange={e => setUsername(e.target.value)} autoFocus />
        <label style={s.label}>Passwort</label>
        <input style={s.input} type="password" value={password}
          onChange={e => setPassword(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && handleAuth()}
        />
        <button style={s.btn} onClick={handleAuth} disabled={loading}>
          {loading ? 'Bitte warten…' : status === 'setup' ? 'Konto erstellen' : 'Anmelden'}
        </button>
      </div>
    </div>
  )
}
