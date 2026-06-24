import { useState } from 'react'

export type DurationUnit = 'minutes' | 'hours' | 'days'

const UNIT_SECONDS: Record<DurationUnit, number> = {
  minutes: 60,
  hours: 3600,
  days: 86400,
}

const UNIT_LABEL: Record<DurationUnit, string> = {
  minutes: 'Minutes',
  hours: 'Hours',
  days: 'Days',
}

export function durationToSeconds(value: number, unit: DurationUnit): number {
  return Math.round(value * UNIT_SECONDS[unit])
}

/** Pick the largest whole unit that represents a given number of seconds. */
export function secondsToDuration(seconds: number): { value: number; unit: DurationUnit } {
  if (seconds % UNIT_SECONDS.days === 0) return { value: seconds / UNIT_SECONDS.days, unit: 'days' }
  if (seconds % UNIT_SECONDS.hours === 0)
    return { value: seconds / UNIT_SECONDS.hours, unit: 'hours' }
  return { value: Math.round(seconds / UNIT_SECONDS.minutes), unit: 'minutes' }
}

/**
 * A labelled number + unit selector that reports its value in seconds.
 * Controlled via `seconds` / `onChange`.
 */
export default function DurationPicker({
  label,
  seconds,
  onChange,
  minSeconds = 0,
  hint,
}: {
  label: string
  seconds: number
  onChange: (seconds: number) => void
  minSeconds?: number
  hint?: string
}) {
  const initial = secondsToDuration(seconds)
  const [value, setValue] = useState<number>(initial.value)
  const [unit, setUnit] = useState<DurationUnit>(initial.unit)

  const emit = (v: number, u: DurationUnit) => {
    setValue(v)
    setUnit(u)
    onChange(durationToSeconds(v, u))
  }

  const belowMin = durationToSeconds(value, unit) < minSeconds

  return (
    <div className="space-y-1">
      <span className="text-xs text-muted">{label}</span>
      <div className="flex">
        <input
          type="number"
          min={0}
          value={value}
          onChange={(e) => emit(Math.max(0, Number(e.target.value)), unit)}
          className="input-field rounded-r-none border-r-0"
        />
        <select
          value={unit}
          onChange={(e) => emit(value, e.target.value as DurationUnit)}
          className="input-field w-32 rounded-l-none border-l border-border bg-surface-2"
        >
          {(Object.keys(UNIT_LABEL) as DurationUnit[]).map((u) => (
            <option key={u} value={u}>
              {UNIT_LABEL[u]}
            </option>
          ))}
        </select>
      </div>
      {belowMin && (
        <p className="text-xs text-amber-600 dark:text-amber-400">
          Minimum is {secondsToDuration(minSeconds).value} {secondsToDuration(minSeconds).unit}.
        </p>
      )}
      {hint && !belowMin && <p className="text-xs text-muted">{hint}</p>}
    </div>
  )
}
