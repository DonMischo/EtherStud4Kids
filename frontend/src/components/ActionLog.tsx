import { useEffect, useState } from 'react'
import { api } from '../api'
import { useTheme } from '../useTheme'
import type { ActionLogEntry } from '../types'

interface Props {
  roomCode: string
  token: string
}

type Filter = 'all' | 'connection' | 'edits' | 'other'

const FILTER_GROUPS: Record<Filter, string[]> = {
  all:        [],
  connection: ['connect', 'disconnect', 'join', 'kick'],
  edits:      ['insert', 'delete', 'replace'],
  other:      ['save'],
}

const ACTION_COLORS: Record<string, { light: string; dark: string }> = {
  join:       { light: '#bbf7d0', dark: '#14532d' },
  disconnect: { light: '#e5e7eb', dark: '#334155' },
  connect:    { light: '#dbeafe', dark: '#1e3a5f' },
  kick:       { light: '#fee2e2', dark: '#7f1d1d' },
  save:       { light: '#fef9c3', dark: '#713f12' },
  insert:     { light: '#f3f4f6', dark: '#263348' },
  delete:     { light: '#ffe4e6', dark: '#4c0519' },
  replace:    { light: '#fef3c7', dark: '#451a03' },
}

export default function ActionLog({ roomCode, token }: Props) {
  const [logs, setLogs] = useState<ActionLogEntry[]>([])
  const [filter, setFilter] = useState<Filter>('all')
  const { isDark } = useTheme()

  useEffect(() => {
    const load = async () => {
      try { setLogs(await api.getLog(roomCode, token)) } catch {}
    }
    load()
    const id = setInterval(() => { if (!document.hidden) load() }, 4000)
    return () => clearInterval(id)
  }, [roomCode, token])

  const visible = (filter === 'all'
    ? logs
    : logs.filter(l => FILTER_GROUPS[filter].includes(l.action))
  ).slice(0, 50)

  const btnStyle = (active: boolean): React.CSSProperties => ({
    flex: 1, padding: '3px 0', fontSize: 11, fontWeight: active ? 700 : 400,
    borderRadius: 5, border: 'none', cursor: 'pointer',
    background: active ? 'var(--accent)' : 'var(--bg-subtle)',
    color: active ? '#fff' : 'var(--text-muted)',
  })

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {/* Filter bar */}
      <div style={{ display: 'flex', gap: 4 }}>
        {(['all', 'connection', 'edits', 'other'] as Filter[]).map(f => (
          <button key={f} style={btnStyle(filter === f)} onClick={() => setFilter(f)}>
            {f === 'all' ? 'All' : f === 'connection' ? '🔌' : f === 'edits' ? '✏️' : '📁'}
          </button>
        ))}
      </div>

      {/* Log entries */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 3, maxHeight: 220, overflowY: 'auto' }}>
        {visible.length === 0 && (
          <div style={{ color: 'var(--text-muted)', fontSize: 12 }}>No entries</div>
        )}
        {visible.map(l => {
          const colors = ACTION_COLORS[l.action] ?? ACTION_COLORS.insert
          return (
            <div key={l.id} style={{
              display: 'flex', gap: 6, alignItems: 'baseline',
              padding: '3px 7px', borderRadius: 5, fontSize: 11,
              background: isDark ? colors.dark : colors.light,
            }}>
              <span style={{ color: 'var(--text-muted)', flexShrink: 0 }}>
                {new Date(l.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
              </span>
              <span style={{ fontWeight: 600, color: 'var(--text-primary)', flexShrink: 0 }}>{l.participant_name}</span>
              <span style={{ color: 'var(--text-secondary)', flexShrink: 0 }}>{l.action}</span>
              {l.detail && <span style={{ color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{l.detail}</span>}
            </div>
          )
        })}
      </div>
    </div>
  )
}
