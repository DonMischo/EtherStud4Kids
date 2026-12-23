import type { Room, Participant, ListedParticipant, ActionLogEntry } from './types'

const BASE = ''

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    // For a file the browser sets the type itself, including the boundary.
    headers: init?.body instanceof FormData ? undefined : { 'Content-Type': 'application/json' },
    ...init,
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }))
    throw new Error(err.detail ?? 'Request failed')
  }
  return res.json()
}

export const api = {
  createRoom: (teacher_name: string, password: string, room_name?: string) =>
    req<Room>('/api/rooms', {
      method: 'POST',
      body: JSON.stringify({ teacher_name, password, room_name: room_name || null }),
    }),

  patchRoom: (code: string, token: string, changes: Partial<Pick<Room, 'is_permanent' | 'mode'>>) =>
    req<Room>(`/api/rooms/${code}?token=${token}`, {
      method: 'PATCH',
      body: JSON.stringify(changes),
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
    req<ListedParticipant[]>(`/api/rooms/${code}/participants?token=${token}`),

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

  uploadFile: (code: string, token: string, file: File) => {
    const body = new FormData()
    body.append('file', file)
    return req<{ url: string; filename: string; is_image: boolean }>(
      `/api/rooms/${code}/files?token=${token}`, { method: 'POST', body })
  },

  logActivity: (code: string, token: string, action: string, detail: string) =>
    req(`/api/rooms/${code}/activity?token=${token}`, {
      method: 'POST',
      body: JSON.stringify({ action, detail }),
    }),

  admin: {
    status: () => req<{ exists: boolean }>('/api/admin/status'),
    setup: (username: string, password: string) =>
      req<{ token: string }>('/api/admin/setup', {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      }),
    login: (username: string, password: string) =>
      req<{ token: string }>('/api/admin/login', {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      }),
    rooms: (token: string) => req<Room[]>(`/api/admin/rooms?token=${token}`),
    deleteRoom: (code: string, token: string) =>
      req(`/api/admin/rooms/${code}?token=${token}`, { method: 'DELETE' }),
  },
}
