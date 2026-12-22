import { useMemo } from 'react';
import { Clock } from 'lucide-react';
import { formatDisplayTime, minutesToTime, normalizeTimeHHMM, timeToMinutes } from '../lib/scheduling';

interface TimeSelect12hProps {
  id?: string;
  value: string; // Stored internally as 24h "HH:MM" (or "" when allowEmpty)
  onChange: (value: string) => void;
  stepMinutes?: number; // Default 15 min
  allowEmpty?: boolean;
  emptyLabel?: string;
  required?: boolean;
  className?: string;
  ariaLabel?: string;
}

/**
 * Selector de hora en formato normal de 12 horas (AM / PM).
 * Internamente mantiene el valor "HH:MM" para compatibilidad con Supabase y cálculos de agenda.
 */
export function TimeSelect12h({
  id,
  value,
  onChange,
  stepMinutes = 15,
  allowEmpty = false,
  emptyLabel = 'Sin descanso',
  required = false,
  className = '',
  ariaLabel,
}: TimeSelect12hProps) {
  const normalized = normalizeTimeHHMM(value);

  const options = useMemo(() => {
    const list: Array<{ value: string; label: string }> = [];
    const step = Math.max(5, Math.min(60, stepMinutes));

    for (let mins = 0; mins < 24 * 60; mins += step) {
      const val = minutesToTime(mins);
      list.push({ value: val, label: formatDisplayTime(val) });
    }

    // Preserve any custom minute value not aligned to the step grid
    if (normalized && !list.some((opt) => opt.value === normalized)) {
      list.push({ value: normalized, label: formatDisplayTime(normalized) });
      list.sort((a, b) => timeToMinutes(a.value) - timeToMinutes(b.value));
    }

    return list;
  }, [stepMinutes, normalized]);

  return (
    <div className={`relative ${className}`}>
      <Clock className="w-3.5 h-3.5 text-[#A1A1AA] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
      <select
        id={id}
        value={normalized}
        required={required}
        aria-label={ariaLabel}
        onChange={(e) => onChange(e.target.value)}
        className="w-full min-h-[46px] pl-8 pr-3 rounded-xl bg-[#0B0B0D] border border-[#26262E] text-sm font-medium tabular-nums text-[#F4F3EF] focus:outline-none focus:border-[#D4A044] cursor-pointer"
      >
        {allowEmpty && <option value="">{emptyLabel}</option>}
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );
}
