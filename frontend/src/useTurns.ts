import { useEffect, useRef, useState } from 'react'

export type TurnAction =
  | { action: 'next_turn' | 'clear_turn' }
  | { action: 'set_turn'; participant_id: string }

/** Wortstaffel: whose turn it is, and how to change that. Connected only while `enabled`. */
export function useTurns(roomCode: string, token: string | undefined, enabled: boolean) {
  const [current, setCurrent] = useState<string | null>(null)
  const socket = useRef<WebSocket | null>(null)

  useEffect(() => {
    if (!enabled || !token) return
    let retry: ReturnType<typeof setTimeout> | undefined
    let done = false
    const connect = () => {
      const proto = window.location.protocol === 'https:' ? 'wss' : 'ws'
      const ws = new WebSocket(`${proto}://${window.location.host}/ws/${roomCode}/turns?token=${token}`)
      ws.onmessage = e => setCurrent(JSON.parse(e.data).current)
      // Without a new connection a student would stay locked out after a Wi-Fi drop.
      ws.onclose = e => { if (!done && e.code !== 4001) retry = setTimeout(connect, 2000) }
      socket.current = ws
    }
    connect()
    return () => { done = true; clearTimeout(retry); socket.current?.close(); setCurrent(null) }
  }, [roomCode, token, enabled])

  const send = (msg: TurnAction) => {
    if (socket.current?.readyState === WebSocket.OPEN) socket.current.send(JSON.stringify(msg))
  }
  return { current, send }
}
