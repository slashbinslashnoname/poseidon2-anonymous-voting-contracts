import { useTheme, type Theme } from '@/lib/theme'

const OPTIONS: { value: Theme; label: string; icon: string }[] = [
  { value: 'light', label: 'Light', icon: '☀' },
  { value: 'system', label: 'System', icon: '🖳' },
  { value: 'dark', label: 'Dark', icon: '☾' },
]

export default function ThemeToggle() {
  const { theme, setTheme } = useTheme()
  return (
    <div className="inline-flex items-center rounded-lg border border-border bg-surface p-0.5">
      {OPTIONS.map((opt) => {
        const active = theme === opt.value
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => setTheme(opt.value)}
            title={opt.label}
            aria-pressed={active}
            className={`flex h-7 w-7 items-center justify-center rounded-md text-sm transition-colors ${
              active
                ? 'bg-surface-2 text-foreground shadow-sm'
                : 'text-muted hover:text-foreground'
            }`}
          >
            <span aria-hidden>{opt.icon}</span>
          </button>
        )
      })}
    </div>
  )
}
