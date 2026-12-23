import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import * as Y from 'yjs'
import Editor, { type EditorHandle } from '../components/Editor'
import type { Participant } from '../types'

const seen = vi.hoisted(() => ({ connections: 0, provider: null as any }))

/** Like the real provider but without a network: connects when built unless told not to. */
vi.mock('y-websocket', async () => {
  const { Awareness } = await import('y-protocols/awareness')
  return {
    WebsocketProvider: class {
      awareness: InstanceType<typeof Awareness>
      private listeners: Record<string, ((e: unknown) => void)[]> = {}
      constructor(_url: string, _room: string, doc: Y.Doc, opts: { connect?: boolean }) {
        this.awareness = new Awareness(doc)
        seen.provider = this
        if (opts.connect !== false) this.connect()
      }
      on(name: string, f: (e: unknown) => void) { (this.listeners[name] ??= []).push(f) }
      connect() {
        seen.connections++
        this.listeners.status?.forEach(f => f({ status: 'connected' }))
      }
      destroy() { this.awareness.destroy() }
    },
  }
})

;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true

async function show(props: Partial<React.ComponentProps<typeof Editor>>, is_teacher: boolean) {
  const participant = { id: 'p', name: 'Bo', color: '#112233', session_token: 't', is_teacher } as Participant
  const box = document.body.appendChild(document.createElement('div'))
  const root = createRoot(box)
  const ref = { current: null as EditorHandle | null }
  seen.connections = 0
  await act(async () => root.render(
    <Editor ref={ref} roomCode="ABC123" participant={participant} mode="free" {...props} />))
  return { box, ref, close: () => act(async () => root.unmount()) }
}

it('shows the connection and connects exactly once', async () => {
  const { box, close } = await show({}, true)
  expect(box.textContent).toContain('● Connected')
  expect(seen.connections).toBe(1)
  await close()
})

it('a document with a large pasted image can still be saved', async () => {
  const doc = new Y.Doc()
  const img = new Y.XmlElement('image')
  img.setAttribute('src', 'data:image/png;base64,' + 'A'.repeat(400_000))
  doc.getXmlFragment('default').push([img])
  const state = Buffer.from(Y.encodeStateAsUpdate(doc)).toString('base64')
  const { ref, close } = await show({ initialYdocState: state }, true)
  const saved = new Y.Doc()
  Y.applyUpdate(saved, Buffer.from(ref.current!.getYdocState(), 'base64'))
  expect(saved.getXmlFragment('default').toString()).toContain('A'.repeat(400_000))
  await close()
})

it('a student who is not on turn sees the text but no tools', async () => {
  const { box, close } = await show({ mode: 'wortstaffel', readOnly: true }, false)
  expect(box.querySelector('[contenteditable]')!.getAttribute('contenteditable')).toBe('false')
  expect(box.querySelector('[title^="Bold"]')).toBeNull()
  await close()
})

it('students follow the mode the teacher announces', async () => {
  const onModeChange = vi.fn()
  const student = await show({ onModeChange }, false)
  const { awareness } = seen.provider
  awareness.states.set(99, { roomMode: 'wortstaffel' })
  awareness.emit('change', [{}, 'test'])
  expect(onModeChange).toHaveBeenCalledWith('wortstaffel')
  await student.close()

  const teacher = await show({ mode: 'wortstaffel' }, true)
  expect(seen.provider.awareness.getLocalState().roomMode).toBe('wortstaffel')
  await teacher.close()
})
