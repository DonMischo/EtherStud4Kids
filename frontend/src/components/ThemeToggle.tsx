import { useTheme } from '../useTheme'

export default function ThemeToggle() {
  const { isDark, toggleTheme } = useTheme()
  return (
    <button
      onClick={toggleTheme}
      title={isDark ? 'Light mode' : 'Dark mode'}
      style={{
        padding: '6px 10px', borderRadius: 8, border: 'none',
        background: 'var(--bg-subtle)', color: 'var(--text-secondary)',
        cursor: 'pointer', fontSize: 16, lineHeight: 1,
      }}
    >
      {isDark ? '☀️' : '🌙'}
    </button>
  )
}
