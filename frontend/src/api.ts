import type { Room, Participant, ActionLogEntry } from './types'

const BASE = import.meta.env.VITE_API_URL ?? ''

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }))
    throw new Error(err.detail ?? 'Request failed')
  }
  return res.json()
}

export const api = {
  createRoom: (teacher_name: string, password: string) =>
    req<Room>('/api/rooms', {
      method: 'POST',
      body: JSON.stringify({ teacher_name, password }),
    }),

  teacherLogin: (code: string, password: string) =>
    req<Participant>(`/api/rooms/${code}/teacher-login`, {
      method: 'POST',
      body: JSON.stringify({ password }),
    }),

  getRoom: (code: string) => req<Room>(`/api/rooms/${code}`),

  joinRoom: (code: string, name: string) =>
    req<Participant>(`/api/rooms/${code}/join`, {
      method: 'POST',
      body: JSON.stringify({ name }),
    }),

  listParticipants: (code: string, token: string) =>
    req<Participant[]>(`/api/rooms/${code}/participants?token=${token}`),

  kick: (code: string, token: string, participant_id: string) =>
    req(`/api/rooms/${code}/kick?token=${token}`, {
      method: 'POST',
      body: JSON.stringify({ participant_id }),
    }),

  toggleRejoin: (code: string, token: string, participant_id: string, allowed: boolean) =>
    req(`/api/rooms/${code}/rejoin-toggle?token=${token}`, {
      method: 'POST',
      body: JSON.stringify({ participant_id, allowed }),
    }),

  getLog: (code: string, token: string) =>
    req<ActionLogEntry[]>(`/api/rooms/${code}/log?token=${token}`),

  saveDocument: (code: string, token: string, ydoc_state: string) =>
    req(`/api/rooms/${code}/document/save?token=${token}`, {
      method: 'POST',
      body: JSON.stringify({ ydoc_state }),
    }),

  loadDocument: (code: string, token: string) =>
    req<{ ydoc_state: string | null }>(`/api/rooms/${code}/document?token=${token}`),

  logActivity: (code: string, token: string, action: string, detail: string) =>
    req(`/api/rooms/${code}/activity?token=${token}`, {
      method: 'POST',
      body: JSON.stringify({ action, detail }),
    }),
}
