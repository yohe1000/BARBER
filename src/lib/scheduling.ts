import { Appointment, Barbershop, ShopSubscriptionStatus } from '../types/database';

/**
 * Convierte "HH:MM" o "HH:MM:SS" a minutos desde medianoche.
 */
export function timeToMinutes(timeStr: string): number {
  const clean = timeStr.trim().slice(0, 5);
  const [hStr, mStr] = clean.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
}

/**
 * Convierte minutos desde medianoche a "HH:MM".
 */
export function minutesToTime(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, totalMinutes));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Normaliza "09:00:00" -> "09:00"
 */
export function normalizeTimeHHMM(timeStr: string | null | undefined): string {
  if (!timeStr) return '';
  return timeStr.trim().slice(0, 5);
}

/**
 * Formatea hora 24h ("14:30") a formato normal de 12 horas ("2:30 PM").
 */
export function formatDisplayTime(timeStr: string): string {
  if (!timeStr || !timeStr.trim()) return '';
  const mins = timeToMinutes(timeStr);
  const h24 = Math.floor(mins / 60);
  const m = mins % 60;
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

/**
 * Formatea un rango de horas en formato normal de 12 horas ("9:00 AM – 8:00 PM").
 */
export function formatTimeRange(startStr: string, endStr: string): string {
  if (!startStr || !endStr) return '';
  return `${formatDisplayTime(startStr)} – ${formatDisplayTime(endStr)}`;
}

/**
 * Devuelve fecha local en formato YYYY-MM-DD.
 */
export function getLocalDateString(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getTomorrowDateString(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return getLocalDateString(d);
}

export function formatReadableDate(dateStr: string): string {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3) return dateStr;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  return new Intl.DateTimeFormat('es-VE', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

export function formatShortExpiry(isoDate: string | null | undefined): string {
  if (!isoDate) return 'Sin suscripción';
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return 'Fecha inválida';
  return new Intl.DateTimeFormat('es-VE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

export function getDaysUntilExpiry(isoDate: string | null | undefined): number | null {
  if (!isoDate) return null;
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return null;
  const diffMs = d.getTime() - Date.now();
  return Math.ceil(diffMs / (1000 * 60 * 60 * 24));
}

export function isSubscriptionExpired(subscriptionEndsAt: string | null | undefined): boolean {
  if (!subscriptionEndsAt) return true;
  const end = new Date(subscriptionEndsAt);
  if (Number.isNaN(end.getTime())) return true;
  // Consider valid through end of expiration day if stored as YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(subscriptionEndsAt.trim())) {
    const [y, m, d] = subscriptionEndsAt.trim().split('-').map(Number);
    const endOfDay = new Date(y, m - 1, d, 23, 59, 59, 999);
    return endOfDay.getTime() < Date.now();
  }
  return end.getTime() < Date.now();
}

export function isBarbershopOperational(shop: Barbershop): boolean {
  if (!shop.is_active) return false;
  if (isSubscriptionExpired(shop.subscription_ends_at)) return false;
  return true;
}

export function getShopStatus(shop: Barbershop): ShopSubscriptionStatus {
  if (!shop.is_active && !shop.subscription_ends_at) {
    return 'pendiente';
  }
  if (isSubscriptionExpired(shop.subscription_ends_at)) {
    return 'vencida';
  }
  if (!shop.is_active) {
    return 'pendiente';
  }
  return 'activa';
}

export function getShopStatusLabel(status: ShopSubscriptionStatus): string {
  switch (status) {
    case 'activa':
      return 'Activa';
    case 'pendiente':
      return 'Pendiente';
    case 'vencida':
      return 'Vencida';
  }
}

export function addDaysToSubscription(currentEnd: string | null | undefined, days: number): string {
  const now = new Date();
  let base = now;
  if (currentEnd) {
    const parsed = new Date(currentEnd);
    if (!Number.isNaN(parsed.getTime()) && parsed.getTime() > now.getTime()) {
      base = parsed;
    }
  }
  const updated = new Date(base.getTime());
  updated.setDate(updated.getDate() + days);
  return updated.toISOString();
}

export interface TimeSlot {
  start_time: string;
  end_time: string;
  label: string;
}

const ACTIVE_BLOCKING_STATUSES = new Set(['pendiente', 'en_silla', 'bloqueado']);

/**
 * Calcula dinámicamente los bloques disponibles para un barbero, servicio y fecha.
 * - Toma open_time a close_time según slot_interval_min.
 * - Excluye horario de almuerzo (break_start a break_end).
 * - Excluye horas ya pasadas si es hoy.
 * - Excluye cualquier bloque donde la duración del servicio choque con citas activas.
 */
export function calculateAvailableSlots(params: {
  openTime: string;
  closeTime: string;
  breakStart?: string | null;
  breakEnd?: string | null;
  slotIntervalMin: number;
  serviceDurationMin: number;
  selectedDate: string;
  appointments: Appointment[];
  barberId: string;
}): TimeSlot[] {
  const {
    openTime,
    closeTime,
    breakStart,
    breakEnd,
    slotIntervalMin,
    serviceDurationMin,
    selectedDate,
    appointments,
    barberId,
  } = params;

  const openMins = timeToMinutes(openTime || '09:00');
  const closeMins = timeToMinutes(closeTime || '20:00');
  const step = Math.max(10, Math.min(120, Number(slotIntervalMin) || 30));
  const duration = Math.max(10, Number(serviceDurationMin) || 30);

  if (openMins >= closeMins) return [];

  const hasBreak =
    Boolean(breakStart && breakStart.trim()) &&
    Boolean(breakEnd && breakEnd.trim()) &&
    timeToMinutes(breakStart!) < timeToMinutes(breakEnd!);
  const breakStartMins = hasBreak ? timeToMinutes(breakStart!) : -1;
  const breakEndMins = hasBreak ? timeToMinutes(breakEnd!) : -1;

  const isToday = selectedDate === getLocalDateString();
  const now = new Date();
  const nowMins = now.getHours() * 60 + now.getMinutes();

  const busyRanges = appointments
    .filter(
      (a) =>
        a.barber_id === barberId &&
        a.appointment_date === selectedDate &&
        ACTIVE_BLOCKING_STATUSES.has(a.status)
    )
    .map((a) => ({
      start: timeToMinutes(a.start_time),
      end: timeToMinutes(a.end_time),
    }));

  const slots: TimeSlot[] = [];

  for (let start = openMins; start + duration <= closeMins; start += step) {
    const end = start + duration;

    // Excluir horas pasadas si la fecha es hoy (buffer mínimo de 5 min)
    if (isToday && start <= nowMins + 5) {
      continue;
    }

    // Excluir solapamiento con almuerzo
    if (hasBreak && start < breakEndMins && end > breakStartMins) {
      continue;
    }

    // Excluir choque con cualquier cita activa del barbero
    const collides = busyRanges.some((busy) => start < busy.end && end > busy.start);
    if (collides) {
      continue;
    }

    const startStr = minutesToTime(start);
    const endStr = minutesToTime(end);
    slots.push({
      start_time: startStr,
      end_time: endStr,
      label: formatDisplayTime(startStr),
    });
  }

  return slots;
}
