export interface Room {
  id: string
  code: string
  room_name: string | null
  teacher_name: string
  created_at: string
  is_active: boolean
  is_permanent: boolean
}

export interface Participant {
  id: string
  name: string
  color: string
  session_token: string
  is_kicked: boolean
  rejoin_allowed: boolean
  is_teacher: boolean
  joined_at: string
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
