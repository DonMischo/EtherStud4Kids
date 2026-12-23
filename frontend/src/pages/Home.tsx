import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api'
import ThemeToggle from '../components/ThemeToggle'

const ROOMS_KEY = 'es4k_rooms'

interface StoredRoom {
  code: string
  room_name: string | null
  teacher_name: string
  is_permanent: boolean
  session_token: string
  created_at: string
}

function loadRooms(): StoredRoom[] {
  try { return JSON.parse(localStorage.getItem(ROOMS_KEY) ?? '[]') } catch { return [] }
}
function saveRooms(rooms: StoredRoom[]) {
  localStorage.setItem(ROOMS_KEY, JSON.stringify(rooms))
}

const ROOM_NAME_RE = /^[a-zA-Z0-9_]{1,8}$/

const inp: React.CSSProperties = {
  width: '100%', padding: '10px 12px', borderRadius: 8,
  border: '1.5px solid var(--border-input)', fontSize: 15, marginBottom: 14,
  outline: 'none', boxSizing: 'border-box',
  background: 'var(--bg-input)', color: 'var(--text-primary)',
}
const lbl: React.CSSProperties = {
  display: 'block', fontSize: 13, fontWeight: 600,
  color: 'var(--text-secondary)', marginBottom: 5,
}
const btn: React.CSSProperties = {
  width: '100%', padding: '11px 0', borderRadius: 8, border: 'none',
  background: 'var(--accent)', color: '#fff', fontWeight: 700, fontSize: 15, cursor: 'pointer',
}

export default function Home() {
  const nav = useNavigate()
  const [tab, setTab] = useState<'create' | 'login'>('create')
  const [rooms, setRooms] = useState<StoredRoom[]>(loadRooms)

  const [roomName, setRoomName] = useState('')
  const [name, setName] = useState('')
  const [pw, setPw] = useState('')
  const [code, setCode] = useState('')
  const [loginPw, setLoginPw] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  // On mount: silently prune rooms that no longer exist (temporär rooms get deleted)
  useEffect(() => {
    const current = loadRooms()
    if (current.length === 0) return
    Promise.allSettled(
      current.map(r => api.getRoom(r.room_name ?? r.code))
    ).then(results => {
      const alive = current.filter((_, i) => results[i].status === 'fulfilled')
      if (alive.length !== current.length) {
        saveRooms(alive)
        setRooms(alive)
      }
    })
  }, [])

  async function handleCreate() {
    if (roomName && !ROOM_NAME_RE.test(roomName))
      return setError('Raumname: max. 8 Zeichen, nur a–z A–Z 0–9 _')
    if (!name.trim()) return setError('Bitte Namen eingeben')
    if (!pw) return setError('Bitte Passwort eingeben')
    setLoading(true); setError('')
    try {
      const room = await api.createRoom(name.trim(), pw, roomName || undefined)
      const teacher = await api.teacherLogin(room.room_name ?? room.code, pw)
      const slug = room.room_name ?? room.code
      localStorage.setItem(`session_${slug}`, JSON.stringify({ participant: teacher, room_code: slug }))
      const stored: StoredRoom = {
        code: room.code, room_name: room.room_name, teacher_name: room.teacher_name,
        is_permanent: room.is_permanent, session_token: teacher.session_token, created_at: room.created_at,
      }
      const updated = [stored, ...rooms.filter(r => r.code !== room.code)]
      saveRooms(updated); setRooms(updated)
      nav(`/room/${slug}`)
    } catch (e: any) { setError(e.message) }
    finally { setLoading(false) }
  }

  async function handleLogin() {
    if (!code.trim()) return setError('Bitte Raumcode eingeben')
    if (!loginPw) return setError('Bitte Passwort eingeben')
    setLoading(true); setError('')
    try {
      const input = code.trim()
      const teacher = await api.teacherLogin(input, loginPw)
      let slug = input
      try {
        const room = await api.getRoom(input)
        slug = room.room_name ?? room.code
        const stored: StoredRoom = {
          code: room.code, room_name: room.room_name, teacher_name: room.teacher_name,
          is_permanent: room.is_permanent, session_token: teacher.session_token, created_at: room.created_at,
        }
        const updated = [stored, ...rooms.filter(r => r.code !== room.code)]
        saveRooms(updated); setRooms(updated)
      } catch {}
      localStorage.setItem(`session_${slug}`, JSON.stringify({ participant: teacher, room_code: slug }))
      nav(`/room/${slug}`)
    } catch (e: any) { setError(e.message) }
    finally { setLoading(false) }
  }

  async function togglePermanent(room: StoredRoom) {
    const next = !room.is_permanent
    if (!next && !confirm('Temporär: Raum wird gelöscht sobald er leer ist. Fortfahren?')) return
    try {
      await api.patchRoom(room.room_name ?? room.code, room.session_token, { is_permanent: next })
      const updated = rooms.map(r => r.code === room.code ? { ...r, is_permanent: next } : r)
      saveRooms(updated); setRooms(updated)
    } catch (e: any) { alert('Fehler: ' + e.message) }
  }

  function enterRoom(room: StoredRoom) {
    const slug = room.room_name ?? room.code
    const session = localStorage.getItem(`session_${slug}`) ?? localStorage.getItem(`session_${room.code}`)
    if (session) { nav(`/room/${slug}`) }
    else { setTab('login'); setCode(slug); setError('') }
  }

  function removeCard(code: string) {
    const updated = rooms.filter(r => r.code !== code)
    saveRooms(updated); setRooms(updated)
  }

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg-page)', display: 'flex' }}>
      <div style={{ position: 'fixed', top: 16, right: 16, zIndex: 100 }}><ThemeToggle /></div>

      {/* Main area — room cards */}
      <div style={{ flex: 1, padding: '32px 32px 32px 32px', overflowY: 'auto' }}>
        <div style={{ fontSize: 26, fontWeight: 800, color: 'var(--accent)', marginBottom: 4 }}>EtherStud4Kids</div>
        <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 28 }}>Kollaborativer Editor für den Unterricht</div>

        {rooms.length === 0 ? (
          <div style={{ color: 'var(--text-disabled)', fontSize: 14, marginTop: 40, textAlign: 'center' }}>
            Noch keine Räume. Erstelle deinen ersten Raum →
          </div>
        ) : (
          <>
            <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 12, textTransform: 'uppercase', letterSpacing: 1 }}>
              Meine Räume
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14 }}>
              {rooms.map(room => (
                <RoomCard key={room.code} room={room}
                  onEnter={() => enterRoom(room)}
                  onToggle={() => togglePermanent(room)}
                  onRemove={() => removeCard(room.code)}
                />
              ))}
            </div>
          </>
        )}
      </div>

      {/* Sidebar — create / login */}
      <div style={{
        width: 340, flexShrink: 0,
        background: 'var(--bg-card)',
        borderLeft: '1.5px solid var(--border)',
        padding: '32px 24px',
        display: 'flex', flexDirection: 'column',
        minHeight: '100vh',
        boxShadow: '-4px 0 20px var(--shadow)',
      }}>
        {/* Tabs */}
        <div style={{ display: 'flex', gap: 8, marginBottom: 24 }}>
          {(['create', 'login'] as const).map(t => (
            <button key={t} onClick={() => { setTab(t); setError('') }} style={{
              flex: 1, padding: '8px 0', borderRadius: 8, border: 'none', cursor: 'pointer',
              background: tab === t ? 'var(--accent)' : 'var(--border)',
              color: tab === t ? '#fff' : 'var(--text-secondary)',
              fontWeight: 600, fontSize: 13,
            }}>
              {t === 'create' ? 'Erstellen' : 'Anmelden'}
            </button>
          ))}
        </div>

        {error && (
          <div style={{ color: '#dc2626', fontSize: 13, marginBottom: 14, padding: '8px 12px', background: '#fef2f2', borderRadius: 8 }}>
            {error}
          </div>
        )}

        {tab === 'create' ? (
          <>
            <label style={lbl}>Raumname <span style={{ fontWeight: 400, color: 'var(--text-disabled)' }}>(optional, max. 8 Z.)</span></label>
            <input style={inp} value={roomName} onChange={e => setRoomName(e.target.value.slice(0, 8))} placeholder="z.B. Mathe7b" autoFocus />
            <label style={lbl}>Dein Name (Lehrkraft)</label>
            <input style={inp} value={name} onChange={e => setName(e.target.value)} placeholder="Frau Müller" />
            <label style={lbl}>Raumpasswort</label>
            <input style={inp} type="password" value={pw} onChange={e => setPw(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleCreate()} placeholder="Schüler sehen das nicht" />
            <button style={btn} onClick={handleCreate} disabled={loading}>
              {loading ? 'Wird erstellt…' : 'Raum erstellen'}
            </button>
            <div style={{ fontSize: 12, color: 'var(--text-disabled)', marginTop: 12, textAlign: 'center' }}>
              Schüler brauchen nur den Raumcode
            </div>
          </>
        ) : (
          <>
            <label style={lbl}>Raumcode oder -name</label>
            <input
              style={{ ...inp, textTransform: 'uppercase', letterSpacing: 2, fontSize: 18, fontWeight: 700 }}
              value={code} onChange={e => setCode(e.target.value.toUpperCase())}
              placeholder="ABC123" maxLength={8} autoFocus
            />
            <label style={lbl}>Passwort</label>
            <input style={inp} type="password" value={loginPw} onChange={e => setLoginPw(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleLogin()} />
            <button style={btn} onClick={handleLogin} disabled={loading}>
              {loading ? 'Wird angemeldet…' : 'Als Lehrkraft anmelden'}
            </button>
            <div style={{ fontSize: 12, color: 'var(--text-disabled)', marginTop: 12, textAlign: 'center' }}>
              Schüler gehen direkt auf den Join-Link
            </div>
          </>
        )}
      </div>
    </div>
  )
}

function RoomCard({ room, onEnter, onToggle, onRemove }: {
  room: StoredRoom; onEnter: () => void; onToggle: () => void; onRemove: () => void
}) {
  return (
    <div style={{
      background: 'var(--bg-page)', border: '1.5px solid var(--border)', borderRadius: 14,
      padding: '16px 18px', width: 170, boxShadow: '0 2px 10px var(--shadow)',
      display: 'flex', flexDirection: 'column', gap: 8, position: 'relative',
    }}>
      <button onClick={e => { e.stopPropagation(); onRemove() }} title="Karte entfernen" style={{
        position: 'absolute', top: 8, right: 10, background: 'none', border: 'none',
        cursor: 'pointer', color: 'var(--text-disabled)', fontSize: 15, lineHeight: 1, padding: 2,
      }}>×</button>

      <div style={{ fontWeight: 800, fontSize: 20, color: 'var(--accent)', lineHeight: 1.1, paddingRight: 16 }}>
        {room.room_name ?? room.code}
      </div>
      {room.room_name && (
        <div style={{ fontSize: 11, color: 'var(--text-disabled)', letterSpacing: 1 }}>{room.code}</div>
      )}
      <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{room.teacher_name}</div>

      <button onClick={e => { e.stopPropagation(); onToggle() }} style={{
        alignSelf: 'flex-start', fontSize: 11, fontWeight: 600, padding: '2px 8px',
        borderRadius: 99, border: 'none', cursor: 'pointer',
        background: room.is_permanent ? '#dcfce7' : '#fef9c3',
        color: room.is_permanent ? '#15803d' : '#a16207',
      }}>
        {room.is_permanent ? 'permanent' : 'temporär'}
      </button>

      <button onClick={onEnter} style={{
        marginTop: 2, padding: '7px 0', borderRadius: 8, border: 'none',
        background: 'var(--accent)', color: '#fff', fontSize: 13, fontWeight: 600, cursor: 'pointer',
      }}>Betreten</button>
    </div>
  )
}
