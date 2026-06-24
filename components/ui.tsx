import React, { useEffect, useState } from 'react'

/** Ticks every second; used by live countdowns. */
export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000))
  useEffect(() => {
    const id = setInterval(() => setNow(Math.floor(Date.now() / 1000)), intervalMs)
    return () => clearInterval(id)
  }, [intervalMs])
  return now
}

export function formatDuration(seconds: number): string {
  if (seconds <= 0) return '0s'
  const d = Math.floor(seconds / 86400)
  const h = Math.floor((seconds % 86400) / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = seconds % 60
  const parts: string[] = []
  if (d) parts.push(`${d}d`)
  if (h) parts.push(`${h}h`)
  if (m) parts.push(`${m}m`)
  if (!d && !h) parts.push(`${s}s`)
  return parts.slice(0, 2).join(' ')
}

/** Live countdown to a unix-seconds deadline. */
export function Countdown({ deadline, prefix }: { deadline: number; prefix?: string }) {
  const now = useNow()
  const remaining = deadline - now
  if (deadline === 0) return <span className="text-muted">—</span>
  if (remaining <= 0) return <span className="text-muted">ended</span>
  return (
    <span className="tabular-nums">
      {prefix}
      {formatDuration(remaining)}
    </span>
  )
}

type Tone = 'neutral' | 'primary' | 'success' | 'danger' | 'warning'

const toneClasses: Record<Tone, string> = {
  neutral: 'bg-surface-2 text-muted',
  primary: 'bg-primary/10 text-primary',
  success: 'bg-green-500/10 text-green-600 dark:text-green-400',
  danger: 'bg-red-500/10 text-red-600 dark:text-red-400',
  warning: 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
}

export function Badge({
  tone = 'neutral',
  children,
}: {
  tone?: Tone
  children: React.ReactNode
}) {
  return <span className={`badge ${toneClasses[tone]}`}>{children}</span>
}

export function Dot({ tone = 'neutral' }: { tone?: Tone }) {
  const colors: Record<Tone, string> = {
    neutral: 'bg-muted',
    primary: 'bg-primary',
    success: 'bg-green-500',
    danger: 'bg-red-500',
    warning: 'bg-amber-500',
  }
  return <span className={`inline-block h-2 w-2 rounded-full ${colors[tone]}`} />
}

/** Short, copyable address pill. */
export function Address({ value, full }: { value: string; full?: boolean }) {
  const [copied, setCopied] = useState(false)
  const label = full ? value : `${value.slice(0, 6)}…${value.slice(-4)}`
  return (
    <button
      type="button"
      onClick={() => {
        navigator.clipboard?.writeText(value)
        setCopied(true)
        setTimeout(() => setCopied(false), 1200)
      }}
      title={value}
      className="inline-flex items-center gap-1 font-mono text-xs text-muted transition-colors hover:text-foreground"
    >
      {label}
      <span className="text-[10px]">{copied ? '✓' : '⧉'}</span>
    </button>
  )
}

export function Spinner({ className = '' }: { className?: string }) {
  return (
    <span
      className={`inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent ${className}`}
      aria-hidden
    />
  )
}

export function Alert({
  kind,
  children,
}: {
  kind: 'error' | 'success' | 'info'
  children: React.ReactNode
}) {
  const styles = {
    error: 'border-red-500/20 bg-red-500/10 text-red-700 dark:text-red-300',
    success: 'border-green-500/20 bg-green-500/10 text-green-700 dark:text-green-300',
    info: 'border-border bg-surface-2 text-muted',
  }[kind]
  return (
    <div className={`rounded-lg border px-3 py-2 text-sm ${styles}`} role="status">
      {children}
    </div>
  )
}

export function StatTile({
  label,
  value,
  hint,
}: {
  label: string
  value: React.ReactNode
  hint?: React.ReactNode
}) {
  return (
    <div className="stat">
      <div className="label">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums text-foreground">{value}</div>
      {hint && <div className="mt-0.5 text-xs text-muted">{hint}</div>}
    </div>
  )
}

/** Centered modal overlay. */
export function Modal({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean
  onClose: () => void
  title: string
  children: React.ReactNode
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />
      <div className="relative z-10 w-full max-w-lg rounded-2xl border border-border bg-surface p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-semibold text-foreground">{title}</h3>
          <button onClick={onClose} className="btn-ghost h-8 w-8 !p-0" aria-label="Close">
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

/** Right-side slide-in drawer panel. */
export function Drawer({
  open,
  onClose,
  children,
}: {
  open: boolean
  onClose: () => void
  children: React.ReactNode
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  return (
    <>
      <div
        className={`fixed inset-0 z-30 bg-black/40 transition-opacity duration-200 ${
          open ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
        onClick={onClose}
      />
      <aside
        className={`fixed right-0 top-0 z-40 flex h-full w-full max-w-md flex-col overflow-y-auto border-l border-border bg-background shadow-xl transition-transform duration-200 ${
          open ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-3">
          <span className="text-sm font-medium text-muted">Poll details</span>
          <button onClick={onClose} className="btn-ghost h-8 w-8 !p-0" aria-label="Close">
            ✕
          </button>
        </div>
        <div className="flex-1 space-y-5 p-5">{children}</div>
      </aside>
    </>
  )
}

/** Filter chip / segmented button. */
export function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      onClick={onClick}
      className={`rounded-full border px-3 py-1.5 text-sm font-medium transition-colors ${
        active
          ? 'border-primary/40 bg-primary/10 text-primary'
          : 'border-border bg-surface text-muted hover:text-foreground'
      }`}
    >
      {children}
    </button>
  )
}

export function SectionHeader({
  title,
  subtitle,
  right,
}: {
  title: string
  subtitle?: string
  right?: React.ReactNode
}) {
  return (
    <div className="mb-4 flex items-start justify-between gap-4">
      <div>
        <h3 className="text-lg font-semibold text-foreground">{title}</h3>
        {subtitle && <p className="mt-0.5 text-sm text-muted">{subtitle}</p>}
      </div>
      {right}
    </div>
  )
}
