import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Check,
  Copy,
  Download,
  KeyRound,
  Loader2,
  LogOut,
  MessageCircle,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  ExternalLink,
} from 'lucide-react';
import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabase';
import {
  ADMIN_PIN,
  buildWhatsAppLink,
  formatUsd,
  formatVenezuelaPhone,
  getPublicBookingUrl,
} from '../lib/venezuela';
import {
  addDaysToSubscription,
  formatShortExpiry,
  formatTimeRange,
  getDaysUntilExpiry,
  getShopStatus,
  getShopStatusLabel,
} from '../lib/scheduling';
import { downloadCsv } from '../lib/export';
import { navigateTo } from '../lib/router';
import { Barbershop, ShopSubscriptionStatus } from '../types/database';
import { SupabaseNotice } from '../components/SupabaseNotice';

interface AdminShopRow extends Barbershop {
  barber_count: number;
}

export function AdminPage() {
  const [authenticated, setAuthenticated] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');

  const [shops, setShops] = useState<AdminShopRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'todas' | ShopSubscriptionStatus>('todas');
  const [monthlyFeeInput, setMonthlyFeeInput] = useState<string>(() => {
    try {
      return localStorage.getItem('turnobarber_admin_fee') || '15';
    } catch {
      return '15';
    }
  });
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem('turnobarber_admin_fee', monthlyFeeInput);
    } catch {
      // ignore storage errors
    }
  }, [monthlyFeeInput]);

  const monthlyFee = Math.max(0, parseFloat(monthlyFeeInput) || 0);

  const fetchShops = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    setLoading(true);
    setError('');
    try {
      const supabase = getSupabaseClient();
      const { data: shopsData, error: shopsErr } = await supabase
        .from('barbershops')
        .select('*')
        .order('created_at', { ascending: false });

      if (shopsErr) throw shopsErr;

      const { data: barbersData, error: barbersErr } = await supabase
        .from('barbers')
        .select('id, barbershop_id');

      if (barbersErr) throw barbersErr;

      const counts = new Map<string, number>();
      for (const b of barbersData || []) {
        counts.set(b.barbershop_id, (counts.get(b.barbershop_id) || 0) + 1);
      }

      const merged: AdminShopRow[] = (shopsData || []).map((s) => ({
        ...(s as Barbershop),
        barber_count: counts.get(s.id) || 0,
      }));

      setShops(merged);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudieron cargar las barberías desde Supabase.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authenticated && isSupabaseConfigured) {
      fetchShops();
    }
  }, [authenticated, fetchShops]);

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    setPinError('');
    if (pinInput.trim() === ADMIN_PIN) {
      setAuthenticated(true);
      setPinInput('');
    } else {
      setPinError('PIN maestro incorrecto.');
    }
  };

  const handleToggleActive = async (shop: AdminShopRow) => {
    if (!isSupabaseConfigured) return;
    setActionBusyId(shop.id);
    setError('');
    try {
      const supabase = getSupabaseClient();
      const nextActive = !shop.is_active;
      const { error: updateErr } = await supabase
        .from('barbershops')
        .update({ is_active: nextActive })
        .eq('id', shop.id);

      if (updateErr) throw updateErr;

      setShops((prev) =>
        prev.map((s) => (s.id === shop.id ? { ...s, is_active: nextActive } : s))
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Error actualizando estado.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleAdd30Days = async (shop: AdminShopRow) => {
    if (!isSupabaseConfigured) return;
    setActionBusyId(shop.id);
    setError('');
    try {
      const supabase = getSupabaseClient();
      const newExpiry = addDaysToSubscription(shop.subscription_ends_at, 30);
      const { error: updateErr } = await supabase
        .from('barbershops')
        .update({
          is_active: true,
          subscription_ends_at: newExpiry,
        })
        .eq('id', shop.id);

      if (updateErr) throw updateErr;

      setShops((prev) =>
        prev.map((s) =>
          s.id === shop.id
            ? { ...s, is_active: true, subscription_ends_at: newExpiry }
            : s
        )
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Error renovando suscripción.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleCopyLink = async (shop: AdminShopRow) => {
    const url = getPublicBookingUrl(shop.slug);
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = url;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedId(shop.id);
    setTimeout(() => setCopiedId((prev) => (prev === shop.id ? null : prev)), 2000);
  };

  const handleDeleteShop = async (shop: AdminShopRow) => {
    if (!isSupabaseConfigured) return;
    setActionBusyId(shop.id);
    setError('');
    try {
      const supabase = getSupabaseClient();
      const { error: delErr } = await supabase.from('barbershops').delete().eq('id', shop.id);
      if (delErr) throw delErr;
      setShops((prev) => prev.filter((s) => s.id !== shop.id));
      setConfirmDeleteId(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'No se pudo eliminar la barbería.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleExportCsv = () => {
    downloadCsv(
      `barberias-turnobarber-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Nombre', 'Slug', 'Dueño', 'WhatsApp', 'Barberos', 'Estado', 'Vencimiento'],
      filteredShops.map((s) => [
        s.name,
        s.slug,
        s.owner_name,
        formatVenezuelaPhone(s.phone),
        s.barber_count,
        getShopStatusLabel(getShopStatus(s)),
        formatShortExpiry(s.subscription_ends_at),
      ])
    );
  };

  const counts = useMemo(() => {
    let activa = 0;
    let pendiente = 0;
    let vencida = 0;
    for (const s of shops) {
      const st = getShopStatus(s);
      if (st === 'activa') activa += 1;
      else if (st === 'pendiente') pendiente += 1;
      else vencida += 1;
    }
    return { todas: shops.length, activa, pendiente, vencida };
  }, [shops]);

  const filteredShops = useMemo(() => {
    const q = search.trim().toLowerCase();
    return shops.filter((s) => {
      const st = getShopStatus(s);
      if (statusFilter !== 'todas' && st !== statusFilter) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.slug.toLowerCase().includes(q) ||
        s.owner_name.toLowerCase().includes(q) ||
        s.phone.toLowerCase().includes(q)
      );
    });
  }, [shops, search, statusFilter]);

  if (!authenticated) {
    return (
      <main className="max-w-md mx-auto px-4 py-16 sm:py-24">
        <div className="bg-[#141418] border border-[#26262E] rounded-2xl p-6 sm:p-8">
          <div className="w-12 h-12 rounded-xl bg-[#D4A044]/15 border border-[#D4A044]/35 flex items-center justify-center mb-5">
            <KeyRound className="w-5 h-5 text-[#E5B45B]" />
          </div>
          <p className="text-xs font-medium text-[#E5B45B] mb-1.5">Acceso restringido</p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#F4F3EF]">
            Panel Super-Admin
          </h1>
          <p className="mt-2 text-sm text-[#A1A1AA]">
            Ingresa el PIN maestro para administrar suscripciones y enlaces de barberías.
          </p>

          <form onSubmit={handleLogin} className="mt-6 space-y-4">
            <div>
              <label htmlFor="admin-pin" className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                PIN maestro
              </label>
              <input
                id="admin-pin"
                type="password"
                inputMode="numeric"
                autoFocus
                required
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="••••"
                className="w-full min-h-[50px] px-4 rounded-xl bg-[#0B0B0D] border border-[#26262E] font-mono text-lg tracking-widest text-[#F4F3EF] placeholder:text-[#52525B] focus:outline-none focus:border-[#D4A044]"
              />
            </div>

            {pinError && <p className="text-xs text-[#F87171]">{pinError}</p>}

            <button
              type="submit"
              className="w-full min-h-[50px] bg-[#D4A044] text-[#0B0B0D] font-bold text-sm rounded-xl hover:bg-[#E5B45B] active:scale-[0.98] transition-all cursor-pointer"
            >
              Entrar al panel
            </button>
          </form>
        </div>
      </main>
    );
  }

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 pb-20">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
        <div>
          <p className="text-xs font-medium text-[#E5B45B] mb-1.5">Administración SaaS</p>
          <h1 className="font-display text-4xl sm:text-5xl font-bold text-[#F4F3EF] leading-none">
            Barberías registradas
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredShops.length === 0}
            className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl bg-[#141418] border border-[#26262E] text-sm font-medium text-[#F4F3EF] hover:border-[#D4A044]/60 disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-4 h-4 text-[#E5B45B]" />
            Exportar CSV
          </button>
          <button
            type="button"
            onClick={fetchShops}
            disabled={loading || !isSupabaseConfigured}
            className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl bg-[#141418] border border-[#26262E] text-sm font-medium text-[#F4F3EF] hover:border-[#D4A044]/60 disabled:opacity-50 transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Actualizar
          </button>
          <button
            type="button"
            onClick={() => setAuthenticated(false)}
            className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl bg-[#141418] border border-[#26262E] text-sm font-medium text-[#A1A1AA] hover:text-[#F4F3EF] transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Salir
          </button>
        </div>
      </div>

      <div className="mb-6">
        <SupabaseNotice />
      </div>

      {/* Summary metrics strip (unboxed editorial counters + MRR) */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 mb-8 py-5 border-y border-[#26262E]">
        <div>
          <p className="text-xs text-[#A1A1AA]">Total registradas</p>
          <p className="font-display text-3xl sm:text-4xl font-bold text-[#F4F3EF] tabular-nums mt-1">
            {counts.todas}
          </p>
        </div>
        <div>
          <p className="text-xs text-[#A1A1AA]">Activas</p>
          <p className="font-display text-3xl sm:text-4xl font-bold text-[#4ADE80] tabular-nums mt-1">
            {counts.activa}
          </p>
        </div>
        <div>
          <p className="text-xs text-[#A1A1AA]">Pendientes</p>
          <p className="font-display text-3xl sm:text-4xl font-bold text-[#E5B45B] tabular-nums mt-1">
            {counts.pendiente}
          </p>
        </div>
        <div>
          <p className="text-xs text-[#A1A1AA]">Vencidas</p>
          <p className="font-display text-3xl sm:text-4xl font-bold text-[#F87171] tabular-nums mt-1">
            {counts.vencida}
          </p>
        </div>
        <div className="col-span-2 lg:col-span-1">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-[#A1A1AA]">MRR estimado</p>
            <label className="inline-flex items-center gap-1 text-[11px] text-[#71717A]">
              <span>$</span>
              <input
                type="number"
                min={0}
                step="1"
                value={monthlyFeeInput}
                onChange={(e) => setMonthlyFeeInput(e.target.value)}
                aria-label="Tarifa mensual USD"
                className="w-12 bg-[#141418] border border-[#26262E] rounded px-1.5 py-0.5 text-[11px] font-mono text-[#E5B45B] focus:outline-none focus:border-[#D4A044]"
              />
            </label>
          </div>
          <p className="font-display text-3xl sm:text-4xl font-bold text-[#E5B45B] tabular-nums mt-1">
            {formatUsd(counts.activa * monthlyFee)}
          </p>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="flex flex-col md:flex-row gap-3 md:items-center justify-between mb-6">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#71717A] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nombre, slug, dueño o teléfono..."
            className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-[#141418] border border-[#26262E] text-sm text-[#F4F3EF] placeholder:text-[#52525B] focus:outline-none focus:border-[#D4A044]"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#141418] border border-[#26262E] rounded-xl overflow-x-auto">
          {(
            [
              { id: 'todas', label: `Todas (${counts.todas})` },
              { id: 'activa', label: `Activas (${counts.activa})` },
              { id: 'pendiente', label: `Pendientes (${counts.pendiente})` },
              { id: 'vencida', label: `Vencidas (${counts.vencida})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`min-h-[36px] px-3 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                statusFilter === tab.id
                  ? 'bg-[#D4A044] text-[#0B0B0D]'
                  : 'text-[#A1A1AA] hover:text-[#F4F3EF]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="mb-6 px-4 py-3 rounded-xl bg-[#EF4444]/10 border border-[#EF4444]/35 text-sm text-[#FCA5A5]">
          {error}
        </div>
      )}

      {/* List / Table */}
      {loading && shops.length === 0 ? (
        <div className="py-16 flex flex-col items-center justify-center text-[#A1A1AA]">
          <Loader2 className="w-6 h-6 animate-spin text-[#D4A044] mb-3" />
          <p className="text-sm">Cargando barberías...</p>
        </div>
      ) : filteredShops.length === 0 ? (
        <div className="py-16 px-4 text-center bg-[#141418] border border-[#26262E] rounded-2xl">
          <p className="font-display text-2xl font-bold text-[#F4F3EF]">
            {shops.length === 0 ? 'Aún no hay barberías registradas' : 'Sin resultados'}
          </p>
          <p className="mt-2 text-sm text-[#A1A1AA]">
            {shops.length === 0
              ? 'Cuando una barbería complete el formulario de registro, aparecerá aquí para activación.'
              : 'Prueba cambiando el filtro de estado o el texto de búsqueda.'}
          </p>
          {shops.length === 0 && (
            <button
              type="button"
              onClick={() => navigateTo('/registro')}
              className="mt-5 inline-flex items-center gap-2 min-h-[44px] px-5 bg-[#D4A044] text-[#0B0B0D] font-semibold text-sm rounded-xl hover:bg-[#E5B45B] cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Registrar primera barbería
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredShops.map((shop) => {
            const st = getShopStatus(shop);
            const busy = actionBusyId === shop.id;
            const daysLeft = getDaysUntilExpiry(shop.subscription_ends_at);
            const expiringSoon = st === 'activa' && daysLeft !== null && daysLeft >= 0 && daysLeft <= 5;
            const statusColorClass =
              st === 'activa'
                ? 'text-[#4ADE80]'
                : st === 'pendiente'
                ? 'text-[#E5B45B]'
                : 'text-[#F87171]';

            return (
              <article
                key={shop.id}
                className="bg-[#141418] border border-[#26262E] rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <h2 className="font-display text-2xl font-bold text-[#F4F3EF] truncate">
                      {shop.name}
                    </h2>
                    <span className={`text-xs font-semibold ${statusColorClass}`}>
                      {getShopStatusLabel(st)}
                    </span>
                    {expiringSoon && (
                      <span className="text-xs font-medium text-[#E5B45B]">
                        · Vence en {daysLeft} {daysLeft === 1 ? 'día' : 'días'}
                      </span>
                    )}
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#A1A1AA]">
                    <span className="font-mono text-[#E5B45B]">/b/{shop.slug}</span>
                    <span aria-hidden="true">·</span>
                    <span>{shop.owner_name}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      {formatTimeRange(shop.open_time, shop.close_time)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {shop.barber_count} barbero{shop.barber_count === 1 ? '' : 's'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      +{formatVenezuelaPhone(shop.phone)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      Vence: <strong className="text-[#F4F3EF]">{formatShortExpiry(shop.subscription_ends_at)}</strong>
                    </span>
                  </div>
                </div>

                {/* Actions */}
                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  {/* Switch Habilitar / Suspender */}
                  <button
                    type="button"
                    role="switch"
                    aria-checked={shop.is_active}
                    disabled={busy}
                    onClick={() => handleToggleActive(shop)}
                    className="inline-flex items-center gap-2.5 min-h-[44px] px-3.5 rounded-xl bg-[#0B0B0D] border border-[#26262E] text-xs font-medium text-[#F4F3EF] hover:border-[#3F3F4A] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <span
                      className={`w-9 h-5 rounded-full p-0.5 transition-colors flex items-center ${
                        shop.is_active ? 'bg-[#22C55E] justify-end' : 'bg-[#3F3F46] justify-start'
                      }`}
                    >
                      <span className="w-4 h-4 rounded-full bg-[#0B0B0D]" />
                    </span>
                    <span>{shop.is_active ? 'Habilitada' : 'Suspendida'}</span>
                  </button>

                  {/* +30 días */}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleAdd30Days(shop)}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-[#D4A044] text-[#0B0B0D] text-xs font-bold hover:bg-[#E5B45B] disabled:opacity-50 active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap"
                  >
                    {busy ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Plus className="w-3.5 h-3.5" />
                    )}
                    +30 días (Pago confirmado)
                  </button>

                  {/* Copiar link público */}
                  <button
                    type="button"
                    onClick={() => handleCopyLink(shop)}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 rounded-xl bg-[#1C1C22] border border-[#26262E] text-xs font-medium text-[#F4F3EF] hover:border-[#D4A044]/60 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {copiedId === shop.id ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#4ADE80]" />
                        Copiado
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Copiar link
                      </>
                    )}
                  </button>

                  {/* Recordatorio de cobro por WhatsApp */}
                  <a
                    href={buildWhatsAppLink(
                      shop.phone,
                      st === 'activa'
                        ? `¡Hola ${shop.owner_name}! Te escribimos de TurnoBarber sobre tu suscripción de "${shop.name}" (vence el ${formatShortExpiry(shop.subscription_ends_at)}).`
                        : `¡Hola ${shop.owner_name}! Tu agenda "${shop.name}" en TurnoBarber está ${getShopStatusLabel(st).toLowerCase()}. Avísanos cuando realices el pago de la mensualidad (${formatUsd(monthlyFee)}) por Pago Móvil o Zelle para activarla por 30 días.`
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Escribir por WhatsApp a ${shop.name}`}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 rounded-xl bg-[#1C1C22] border border-[#26262E] text-xs font-medium text-[#86EFAC] hover:border-[#22C55E]/60 transition-colors whitespace-nowrap"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    Cobrar / Avisar
                  </a>

                  {/* Abrir link público */}
                  <button
                    type="button"
                    onClick={() => navigateTo(`/b/${shop.slug}`)}
                    aria-label={`Abrir agenda pública de ${shop.name}`}
                    className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-xl bg-[#1C1C22] border border-[#26262E] text-[#A1A1AA] hover:text-[#E5B45B] hover:border-[#D4A044]/60 transition-colors cursor-pointer"
                  >
                    <ExternalLink className="w-4 h-4" />
                  </button>

                  {/* Eliminar con confirmación inline */}
                  {confirmDeleteId === shop.id ? (
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleDeleteShop(shop)}
                        className="min-h-[44px] px-3 rounded-xl bg-[#EF4444] text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                      >
                        Confirmar
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="min-h-[44px] px-2.5 rounded-xl bg-[#1C1C22] text-[#A1A1AA] text-xs cursor-pointer"
                      >
                        No
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(shop.id)}
                      aria-label={`Eliminar ${shop.name}`}
                      className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-xl bg-[#1C1C22] border border-[#26262E] text-[#71717A] hover:text-[#F87171] hover:border-[#EF4444]/50 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </main>
  );
}
