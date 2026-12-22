/**
 * Normaliza números de teléfono de Venezuela para enlaces de WhatsApp (wa.me).
 * 1. Limpia todo carácter no numérico.
 * 2. Si empieza con "0", lo reemplaza por "58".
 * 3. Si no empieza con "58", le antepone "58".
 */
export function formatVenezuelaPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) {
    return '58' + digits.slice(1);
  }
  if (!digits.startsWith('58')) {
    return '58' + digits;
  }
  return digits;
}

/**
 * Construye un enlace directo https://wa.me/ con mensaje codificado.
 */
export function buildWhatsAppLink(phone: string, message: string): string {
  const cleaned = formatVenezuelaPhone(phone);
  return `https://wa.me/${cleaned}?text=${encodeURIComponent(message)}`;
}

export function slugifyBarbershop(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

export function formatUsd(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('es-VE', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: safe % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(safe);
}

export function formatBs(usdAmount: number, bcvRate: number): string {
  const safeUsd = Number.isFinite(usdAmount) ? usdAmount : 0;
  const safeRate = Number.isFinite(bcvRate) && bcvRate > 0 ? bcvRate : 0;
  const bs = safeUsd * safeRate;
  return `Bs. ${new Intl.NumberFormat('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(bs)}`;
}

export function getPublicBookingUrl(slug: string): string {
  if (typeof window === 'undefined') return `#/b/${slug}`;
  return `${window.location.origin}${window.location.pathname}#/b/${slug}`;
}

export const ADMIN_WHATSAPP =
  (import.meta.env?.VITE_ADMIN_WHATSAPP as string | undefined)?.trim() || '584141234567';

export const ADMIN_PIN =
  (import.meta.env?.VITE_ADMIN_PIN as string | undefined)?.trim() || '2026';
