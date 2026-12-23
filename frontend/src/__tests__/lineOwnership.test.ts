import { afterEach, describe, expect, it, vi } from 'vitest'
import { Editor } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import Image from '@tiptap/extension-image'
import Collaboration from '@tiptap/extension-collaboration'
import * as Y from 'yjs'
import { makeLineOwnershipExtension, markSelectedBlocks } from '../components/Editor'

const ME = '#111111', OTHER = '#222222'
const provider: any = { awareness: { getStates: () => new Map(), setLocalStateField() {} } }

function makeEditor(isTeacher: boolean, content: object[]) {
  return new Editor({
    extensions: [StarterKit, Image, makeLineOwnershipExtension(ME, isTeacher, provider)],
    content: { type: 'doc', content },
  })
}
const line = (text: string, attrs = {}) => ({ type: 'paragraph', attrs, content: [{ type: 'text', text }] })
/** Types into the block with the given text and reports whether that was let through. */
function canType(editor: Editor, text: string) {
  let at = -1
  editor.state.doc.descendants((n, pos) => { if (n.isText && n.text === text) at = pos + 1 })
  const before = editor.getText()
  editor.view.dispatch(editor.state.tr.insertText('X', at))
  return editor.getText() !== before
}

afterEach(() => vi.useRealTimers())

describe('who may edit a block', () => {
  const blocks = [
    line('mine', { lineOwner: ME }), line('foreign', { lineOwner: OTHER }), line('teacher', { lineOwner: 'teacher' }),
    line('free', { lineOwner: OTHER, freeBlock: true }), line('locked', { lineOwner: ME, locked: true }),
  ]
  it.each([
    ['student', false, ['mine', 'free']],
    ['teacher', true, ['mine', 'foreign', 'teacher', 'free']],
  ])('%s', (_who, isTeacher, allowed) => {
    const names = ['mine', 'foreign', 'teacher', 'free', 'locked']
    expect(names.filter(n => canType(makeEditor(isTeacher as boolean, blocks), n))).toEqual(allowed)
  })
})

describe('next to a foreign block', () => {
  // foreign: 0–9, mine: 9–15, foreign: 15–23
  const blocks = [line('foreign', { lineOwner: OTHER }), line('mine', { lineOwner: ME }), line('andere', { lineOwner: OTHER })]
  const types = (e: Editor) => e.getJSON().content!.map(n => n.type)

  it('an image can be put into the empty line below it', () => {
    const editor = makeEditor(false, [blocks[0], { type: 'paragraph' }, { type: 'paragraph' }])
    editor.commands.insertContentAt({ from: 10, to: 10 }, { type: 'image', attrs: { src: '/x.png' } })
    expect(types(editor)).toEqual(['paragraph', 'image', 'paragraph'])
  })

  it.each([['above', 8, 10], ['below', 14, 16]])('own text cannot be merged into the one %s', (_where, from, to) => {
    const editor = makeEditor(false, blocks)
    editor.view.dispatch(editor.state.tr.delete(from as number, to as number))
    expect(types(editor)).toHaveLength(3)
  })
})

describe('teacher buttons', () => {
  it('lock, free and reset the current block', () => {
    const editor = makeEditor(true, [line('eins'), line('zwei')])
    editor.commands.setTextSelection(2)
    const attrs = () => editor.getJSON().content!.map(n => [n.attrs!.freeBlock, n.attrs!.locked])
    markSelectedBlocks(editor, 'locked')
    expect(attrs()).toEqual([[null, true], [null, null]])
    expect(canType(editor, 'eins')).toBe(false)
    markSelectedBlocks(editor, 'freeBlock')
    expect(attrs()).toEqual([[true, null], [null, null]])
    markSelectedBlocks(editor, null)
    expect(attrs()).toEqual([[null, null], [null, null]])
  })

  it('reach the entries of a list', () => {
    const editor = makeEditor(true, [{ type: 'bulletList', content: [{ type: 'listItem', content: [line('punkt')] }] }])
    editor.commands.setTextSelection(4)
    markSelectedBlocks(editor, 'locked')
    expect(canType(editor, 'punkt')).toBe(false)
  })
})

it('a free block is not claimed by whoever writes in it', () => {
  vi.useFakeTimers()
  const editor = makeEditor(false, [line('free', { freeBlock: true }), line('neu')])
  expect(canType(editor, 'free')).toBe(true)
  vi.advanceTimersByTime(200)
  expect(editor.getJSON().content!.map(n => n.attrs!.lineOwner)).toEqual([null, ME])
})

it('opening an existing document and typing in it leaves the other blocks untouched', () => {
  const doc = new Y.Doc()
  const fragment = doc.getXmlFragment('default')
  for (const text of ['alt', 'neu']) {
    const p = new Y.XmlElement('paragraph')
    p.insert(0, [new Y.XmlText(text)])
    fragment.push([p])
  }
  const editor = new Editor({
    extensions: [
      StarterKit.configure({ history: false }), Collaboration.configure({ document: doc }),
      makeLineOwnershipExtension(ME, true, provider),
    ],
  })
  const touched = new Set<unknown>()
  fragment.observeDeep(events => events.forEach(e => touched.add(e.target)))
  expect(canType(editor, 'neu')).toBe(true)
  expect(touched.has(fragment.get(0))).toBe(false)
  expect(fragment.get(0).toString()).toBe('<paragraph>alt</paragraph>')
})
