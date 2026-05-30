import { useEffect, useState } from 'react'
import { api } from '../api'
import type { ActionLogEntry } from '../types'

interface Props {
  roomCode: string
  token: string
}

const ACTION_COLORS: Record<string, string> = {
  join: '#bbf7d0',
  disconnect: '#e5e7eb',
  connect: '#dbeafe',
  kick: '#fee2e2',
  save: '#fef9c3',
  edit: '#f3f4f6',
}

export default function ActionLog({ roomCode, token }: Props) {
  const [logs, setLogs] = useState<ActionLogEntry[]>([])

  useEffect(() => {
    const load = async () => {
      try { setLogs(await api.getLog(roomCode, token)) } catch {}
    }
    load()
    const id = setInterval(load, 4000)
    return () => clearInterval(id)
  }, [roomCode, token])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 260, overflowY: 'auto' }}>
      {logs.length === 0 && <div style={{ color: '#9ca3af', fontSize: 13 }}>No activity yet</div>}
      {logs.map(l => (
        <div key={l.id} style={{
          display: 'flex', gap: 8, alignItems: 'baseline',
          padding: '4px 8px', borderRadius: 6,
          background: ACTION_COLORS[l.action] ?? '#f3f4f6',
          fontSize: 12,
        }}>
          <span style={{ color: '#6b7280', flexShrink: 0 }}>
            {new Date(l.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
          </span>
          <span style={{ fontWeight: 600 }}>{l.participant_name}</span>
          <span style={{ color: '#374151' }}>{l.action}</span>
          {l.detail && <span style={{ color: '#6b7280' }}>{l.detail}</span>}
        </div>
      ))}
    </div>
  )
}
