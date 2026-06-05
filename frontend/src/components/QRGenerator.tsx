import { useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { useTheme } from '../useTheme'

interface Props {
  roomCode: string
}

const STORAGE_KEY = 'qr_address_list'

function loadAddressList(): string[] {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]') } catch { return [] }
}
function saveAddressList(list: string[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(list))
}

export default function QRGenerator({ roomCode }: Props) {
  const detected = `${window.location.protocol}//${window.location.host}`
  const [base, setBase] = useState(detected)
  const [custom, setCustom] = useState('')
  const [addressList, setAddressList] = useState<string[]>(loadAddressList)
  const isLocalhost = /^(localhost|127\.|0\.0\.0\.0)/.test(window.location.hostname)
  const [showCustom, setShowCustom] = useState(isLocalhost)
  const { isDark } = useTheme()

  const joinUrl = `${base}/join/${roomCode}`

  function addToList() {
    if (!custom.trim()) return
    const updated = [...new Set([...addressList, custom.trim()])]
    setAddressList(updated)
    saveAddressList(updated)
    setBase(custom.trim())
    setCustom('')
    setShowCustom(false)
  }

  function removeFromList(addr: string) {
    const updated = addressList.filter(a => a !== addr)
    setAddressList(updated)
    saveAddressList(updated)
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <QRCodeSVG value={joinUrl} size={180} bgColor={isDark ? '#1e293b' : '#ffffff'} fgColor={isDark ? '#e2e8f0' : '#000000'} />
      <div style={{ fontSize: 11, wordBreak: 'break-all', color: 'var(--text-muted)', background: 'var(--bg-subtle)', padding: '6px 8px', borderRadius: 6 }}>
        {joinUrl}
      </div>

      {isLocalhost && base === detected && (
        <div style={{ fontSize: 11, background: '#fef9c3', color: '#92400e', border: '1px solid #fde68a', borderRadius: 6, padding: '6px 8px', lineHeight: 1.5 }}>
          ⚠️ <strong>localhost</strong> only works on this machine. For students on other devices, add your LAN IP below (e.g. <code>http://192.168.x.x:3000</code>).
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <button
          style={{ fontSize: 12, padding: '4px 8px', borderRadius: 6, border: '1px solid var(--border-input)', background: 'var(--bg-input)', color: 'var(--text-secondary)', cursor: 'pointer' }}
          onClick={() => setBase(detected)}
        >
          Auto-detect ({detected})
        </button>

        {addressList.map(addr => (
          <div key={addr} style={{ display: 'flex', gap: 4 }}>
            <button
              style={{ flex: 1, fontSize: 12, padding: '4px 8px', borderRadius: 6, border: '1px solid var(--border-input)', background: base === addr ? 'var(--accent-light)' : 'var(--bg-input)', color: base === addr ? 'var(--accent)' : 'var(--text-secondary)', cursor: 'pointer', textAlign: 'left' }}
              onClick={() => setBase(addr)}
            >
              {addr}
            </button>
            <button
              style={{ fontSize: 12, padding: '4px 8px', borderRadius: 6, border: 'none', background: '#fee2e2', color: '#dc2626', cursor: 'pointer' }}
              onClick={() => removeFromList(addr)}
            >✕</button>
          </div>
        ))}

        {showCustom ? (
          <div style={{ display: 'flex', gap: 4 }}>
            <input
              style={{ flex: 1, fontSize: 12, padding: '4px 8px', borderRadius: 6, border: '1px solid var(--border-input)', background: 'var(--bg-input)', color: 'var(--text-primary)', outline: 'none' }}
              value={custom}
              onChange={e => setCustom(e.target.value)}
              placeholder="http://192.168.1.x:3000"
              onKeyDown={e => e.key === 'Enter' && addToList()}
              autoFocus
            />
            <button
              style={{ fontSize: 12, padding: '4px 8px', borderRadius: 6, border: 'none', background: 'var(--accent)', color: '#fff', cursor: 'pointer' }}
              onClick={addToList}
            >Add</button>
          </div>
        ) : (
          <button
            style={{ fontSize: 12, padding: '4px 8px', borderRadius: 6, border: '1px dashed var(--border-input)', background: 'transparent', color: 'var(--text-muted)', cursor: 'pointer' }}
            onClick={() => setShowCustom(true)}
          >+ Custom URL</button>
        )}
      </div>
    </div>
  )
}
