/** free: everyone writes at once. wortstaffel: one student at a time, in turn. */
export type RoomMode = 'free' | 'wortstaffel'

export interface Room {
  id: string
  code: string
  room_name: string | null
  teacher_name: string
  created_at: string
  is_active: boolean
  is_permanent: boolean
  mode: RoomMode
}

export interface ListedParticipant {
  id: string
  name: string
  color: string
  is_kicked: boolean
  rejoin_allowed: boolean
  is_teacher: boolean
  joined_at: string
}

export interface Participant extends ListedParticipant {
  session_token: string
}

export interface ActionLogEntry {
  id: string
  participant_name: string
  action: string
  detail: string | null
  timestamp: string
}

export interface Session {
  participant: Participant
  room_code: string
}
