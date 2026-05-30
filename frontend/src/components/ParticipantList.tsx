import { useEffect, useState } from 'react'
import { api } from '../api'
import type { Participant } from '../types'

interface Props {
  roomCode: string
  token: string
}

export default function ParticipantList({ roomCode, token }: Props) {
  const [participants, setParticipants] = useState<Participant[]>([])

  async function load() {
    try {
      setParticipants(await api.listParticipants(roomCode, token))
    } catch {}
  }

  useEffect(() => {
    load()
    const id = setInterval(load, 3000)
    return () => clearInterval(id)
  }, [roomCode, token])

  async function kick(p: Participant) {
    await api.kick(roomCode, token, p.id)
    load()
  }

  async function toggleRejoin(p: Participant) {
    await api.toggleRejoin(roomCode, token, p.id, !p.rejoin_allowed)
    load()
  }

  const students = participants.filter(p => !p.is_teacher)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {students.length === 0 && <div style={{ color: '#9ca3af', fontSize: 13 }}>No students yet</div>}
      {students.map(p => (
        <div key={p.id} style={{
          display: 'flex', alignItems: 'center', gap: 8,
          padding: '6px 10px', borderRadius: 8,
          background: p.is_kicked ? '#fee2e2' : '#f9fafb',
          opacity: p.is_kicked ? 0.7 : 1,
        }}>
          <div style={{ width: 10, height: 10, borderRadius: '50%', background: p.color, flexShrink: 0 }} />
          <span style={{ flex: 1, fontSize: 14, fontWeight: 500 }}>{p.name}</span>
          {p.is_kicked ? (
            <button
              title="Allow rejoin"
              style={{ fontSize: 11, padding: '2px 8px', borderRadius: 6, border: 'none', background: p.rejoin_allowed ? '#bbf7d0' : '#e5e7eb', cursor: 'pointer' }}
              onClick={() => toggleRejoin(p)}
            >
              {p.rejoin_allowed ? 'Rejoin ON' : 'Kicked'}
            </button>
          ) : (
            <button
              title="Kick"
              style={{ fontSize: 11, padding: '2px 8px', borderRadius: 6, border: 'none', background: '#fee2e2', cursor: 'pointer' }}
              onClick={() => kick(p)}
            >Kick</button>
          )}
        </div>
      ))}
    </div>
  )
}
