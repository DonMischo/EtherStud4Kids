import { useRef, useState } from 'react'
import type { Editor } from '@tiptap/react'

interface Props {
  editor: Editor
  onUploadFile: (file: File) => void
  onMarkBlocks?: (mark: 'freeBlock' | 'locked' | null) => void  // teachers only
}

const UPLOAD_TYPES = '.jpg,.jpeg,.png,.gif,.webp,.svg,.pdf,.docx,.odt,.pptx,.odp,.xlsx,.ods,.txt,.csv,.md'

const sep = <div style={{ width: 1, background: 'var(--border)', margin: '0 4px', alignSelf: 'stretch' }} />

function AlignIcon({ type }: { type: 'left' | 'center' | 'right' | 'justify' }) {
  const w = 14, h = 12, lh = 2, gap = 3
  const lines = {
    left:    [[0, w], [0, w * 0.6], [0, w * 0.8]],
    center:  [[w * 0.1, w * 0.9], [w * 0.2, w * 0.8], [w * 0.05, w * 0.95]],
    right:   [[0, w], [w * 0.4, w], [w * 0.2, w]],
    justify: [[0, w], [0, w], [0, w * 0.6]],
  }[type]
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} fill="currentColor">
      {lines.map(([x1, x2], i) => (
        <rect key={i} x={x1} y={i * (lh + gap)} width={x2 - x1} height={lh} rx={0.5} />
      ))}
    </svg>
  )
}

function Btn({
  onClick, active, title, disabled, children,
}: {
  onClick: () => void
  active?: boolean
  title: string
  disabled?: boolean
  children: React.ReactNode
}) {
  return (
    <button
      onMouseDown={e => { e.preventDefault(); onClick() }}
      title={title}
      disabled={disabled}
      style={{
        padding: '3px 7px',
        borderRadius: 5,
        border: 'none',
        background: active ? 'var(--accent-light)' : 'transparent',
        color: active ? 'var(--accent)' : disabled ? 'var(--text-disabled)' : 'var(--text-secondary)',
        cursor: disabled ? 'default' : 'pointer',
        fontWeight: active ? 700 : 400,
        fontSize: 13,
        lineHeight: '1.4',
      }}
    >
      {children}
    </button>
  )
}

export default function Toolbar({ editor, onUploadFile, onMarkBlocks }: Props) {
  const inTable = editor.isActive('table')
  const [imgDialog, setImgDialog] = useState(false)
  const [imgUrl, setImgUrl] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  function insertImageUrl() {
    if (!imgUrl.trim()) return
    editor.chain().focus().setImage({ src: imgUrl.trim() }).run()
    setImgUrl('')
    setImgDialog(false)
  }

  function uploadFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    onUploadFile(file)
    e.target.value = ''
    setImgDialog(false)
  }

  return (
    <div style={{
      display: 'flex', flexWrap: 'wrap', gap: 2, padding: '6px 10px',
      borderBottom: '1px solid var(--border)', background: 'var(--bg-subtle)', alignItems: 'center',
    }}>

      {/* Text style */}
      <Btn onClick={() => editor.chain().focus().toggleBold().run()} active={editor.isActive('bold')} title="Bold (Ctrl+B)">
        <b>B</b>
      </Btn>
      <Btn onClick={() => editor.chain().focus().toggleItalic().run()} active={editor.isActive('italic')} title="Italic (Ctrl+I)">
        <i>I</i>
      </Btn>
      <Btn onClick={() => editor.chain().focus().toggleUnderline().run()} active={editor.isActive('underline')} title="Underline (Ctrl+U)">
        <u>U</u>
      </Btn>
      <Btn onClick={() => editor.chain().focus().toggleStrike().run()} active={editor.isActive('strike')} title="Strikethrough">
        <s>S</s>
      </Btn>
      <Btn onClick={() => editor.chain().focus().toggleHighlight().run()} active={editor.isActive('highlight')} title="Highlight">
        🖊
      </Btn>

      {sep}

      {/* Headings */}
      <Btn onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()} active={editor.isActive('heading', { level: 1 })} title="Heading 1">
        H1
      </Btn>
      <Btn onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()} active={editor.isActive('heading', { level: 2 })} title="Heading 2">
        H2
      </Btn>
      <Btn onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()} active={editor.isActive('heading', { level: 3 })} title="Heading 3">
        H3
      </Btn>

      {sep}

      {/* Alignment */}
      <Btn onClick={() => editor.chain().focus().setTextAlign('left').run()} active={editor.isActive({ textAlign: 'left' })} title="Linksbündig">
        <AlignIcon type="left" />
      </Btn>
      <Btn onClick={() => editor.chain().focus().setTextAlign('center').run()} active={editor.isActive({ textAlign: 'center' })} title="Zentriert">
        <AlignIcon type="center" />
      </Btn>
      <Btn onClick={() => editor.chain().focus().setTextAlign('right').run()} active={editor.isActive({ textAlign: 'right' })} title="Rechtsbündig">
        <AlignIcon type="right" />
      </Btn>
      <Btn onClick={() => editor.chain().focus().setTextAlign('justify').run()} active={editor.isActive({ textAlign: 'justify' })} title="Blocksatz">
        <AlignIcon type="justify" />
      </Btn>

      {sep}

      {/* Lists */}
      <Btn onClick={() => editor.chain().focus().toggleBulletList().run()} active={editor.isActive('bulletList')} title="Bullet list">
        •≡
      </Btn>
      <Btn onClick={() => editor.chain().focus().toggleOrderedList().run()} active={editor.isActive('orderedList')} title="Ordered list">
        1≡
      </Btn>
      <Btn onClick={() => editor.chain().focus().toggleBlockquote().run()} active={editor.isActive('blockquote')} title="Blockquote">
        "
      </Btn>
      <Btn onClick={() => editor.chain().focus().setHorizontalRule().run()} title="Horizontal rule">
        —
      </Btn>

      {sep}

      {/* Table */}
      <Btn
        onClick={() => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}
        title="Insert table"
        disabled={inTable}
      >
        ⊞
      </Btn>
      {inTable && (<>
        <Btn onClick={() => editor.chain().focus().addRowAfter().run()} title="Add row below">+row</Btn>
        <Btn onClick={() => editor.chain().focus().deleteRow().run()} title="Delete row">−row</Btn>
        <Btn onClick={() => editor.chain().focus().addColumnAfter().run()} title="Add column right">+col</Btn>
        <Btn onClick={() => editor.chain().focus().deleteColumn().run()} title="Delete column">−col</Btn>
        <Btn onClick={() => editor.chain().focus().deleteTable().run()} title="Delete table" active>✕tbl</Btn>
      </>)}

      {sep}

      {/* Image / file */}
      <div style={{ position: 'relative' }}>
        <Btn onClick={() => setImgDialog(d => !d)} active={imgDialog} title="Insert image or file">🖼</Btn>
        {imgDialog && (
          <div style={{
            position: 'absolute', top: '110%', left: 0, zIndex: 50,
            background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 8,
            padding: 10, boxShadow: '0 4px 12px var(--shadow)', width: 240,
          }}>
            <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6, color: 'var(--text-secondary)' }}>Insert image or file</div>
            <input
              style={{ width: '100%', padding: '5px 8px', borderRadius: 5, border: '1px solid var(--border-input)', fontSize: 12, marginBottom: 6, background: 'var(--bg-input)', color: 'var(--text-primary)' }}
              placeholder="https://... or paste URL"
              value={imgUrl}
              onChange={e => setImgUrl(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && insertImageUrl()}
              autoFocus
            />
            <button
              onClick={insertImageUrl}
              style={{ width: '100%', padding: '5px 0', borderRadius: 5, border: 'none', background: '#2563eb', color: '#fff', fontSize: 12, cursor: 'pointer', marginBottom: 6 }}
            >Insert URL</button>
            <button
              onClick={() => fileRef.current?.click()}
              style={{ width: '100%', padding: '5px 0', borderRadius: 5, border: '1px solid var(--border)', background: 'var(--bg-subtle)', color: 'var(--text-secondary)', fontSize: 12, cursor: 'pointer' }}
            >📁 Upload file</button>
            <input ref={fileRef} type="file" accept={UPLOAD_TYPES} style={{ display: 'none' }} onChange={uploadFile} />
          </div>
        )}
      </div>

      {sep}

      {/* History */}
      <Btn onClick={() => editor.chain().focus().undo().run()} disabled={!editor.can().undo()} title="Undo">↩</Btn>
      <Btn onClick={() => editor.chain().focus().redo().run()} disabled={!editor.can().redo()} title="Redo">↪</Btn>

      {onMarkBlocks && (<>
        {sep}
        <Btn onClick={() => onMarkBlocks('freeBlock')} title="Als freie Zone markieren (alle können bearbeiten)">🔓 Frei</Btn>
        <Btn onClick={() => onMarkBlocks('locked')} title="Sperren (niemand kann bearbeiten)">🔒 Sperren</Btn>
        <Btn onClick={() => onMarkBlocks(null)} title="Freigabe oder Sperre aufheben">✕ Aufheben</Btn>
      </>)}

    </div>
  )
}
