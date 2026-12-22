import { useState, useEffect, useMemo, useCallback } from 'react';
import { Download, Loader2, RefreshCw } from 'lucide-react';
import { getSupabaseClient, isSupabaseConfigured } from '../../lib/supabase';
import { formatDisplayTime, getLocalDateString } from '../../lib/scheduling';
import { formatBs, formatUsd } from '../../lib/venezuela';
import { downloadCsv } from '../../lib/export';
import { Appointment, Barber, Barbershop, Service } from '../../types/database';

interface RevenueTabProps {
  shop: Barbershop;
  barbers: Barber[];
  services: Service[];
}

type RangeMode = 'hoy' | '7d' | '30d';

function getStartDateForRange(mode: RangeMode): string {
  const d = new Date();
  if (mode === '7d') d.setDate(d.getDate() - 6);
  if (mode === '30d') d.setDate(d.getDate() - 29);
  return getLocalDateString(d);
}

export function RevenueTab({ shop, barbers, services }: RevenueTabProps) {
  const [range, setRange] = useState<RangeMode>('hoy');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [rows, setRows] = useState<Appointment[]>([]);

  const rateStorageKey = `turnobarber_bcv_rate_${shop.id}`;
  const commStorageKey = `turnobarber_comm_pct_${shop.id}`;

  const [bcvRateInput, setBcvRateInput] = useState<string>(() => {
    try {
      return localStorage.getItem(rateStorageKey) || '';
    } catch {
      return '';
    }
  });
  const [commissionPctInput, setCommissionPctInput] = useState<string>(() => {
    try {
      return localStorage.getItem(commStorageKey) || '50';
    } catch {
      return '50';
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(rateStorageKey, bcvRateInput);
    } catch {
      // Ignore storage errors
    }
  }, [rateStorageKey, bcvRateInput]);

  useEffect(() => {
    try {
      localStorage.setItem(commStorageKey, commissionPctInput);
    } catch {
      // Ignore storage errors
    }
  }, [commStorageKey, commissionPctInput]);

  const bcvRate = Math.max(0, parseFloat(bcvRateInput.replace(',', '.')) || 0);
  const commissionPct = Math.max(0, Math.min(100, parseFloat(commissionPctInput) || 0));

  const serviceMap = useMemo(() => {
    const map = new Map<string, Service>();
    services.forEach((s) => map.set(s.id, s));
    return map;
  }, [services]);

  const barberMap = useMemo(() => {
    const map = new Map<string, Barber>();
    barbers.forEach((b) => map.set(b.id, b));
    return map;
  }, [barbers]);

  const fetchRange = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    setLoading(true);
    setError('');
    try {
      const supabase = getSupabaseClient();
      const startDate = getStartDateForRange(range);
      const endDate = getLocalDateString();

      const { data, error: queryErr } = await supabase
        .from('appointments')
        .select('*')
        .eq('barbershop_id', shop.id)
        .gte('appointment_date', startDate)
        .lte('appointment_date', endDate)
        .order('appointment_date', { ascending: false });

      if (queryErr) throw queryErr;
      setRows((data || []) as Appointment[]);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'No se pudo cargar el reporte.');
    } finally {
      setLoading(false);
    }
  }, [shop.id, range]);

  useEffect(() => {
    fetchRange();
  }, [fetchRange]);

  const metrics = useMemo(() => {
    let completedCount = 0;
    let noShowCount = 0;
    let totalUsd = 0;

    const perBarber = new Map<string, { name: string; count: number; usd: number }>();
    for (const b of barbers) {
      perBarber.set(b.id, { name: b.name, count: 0, usd: 0 });
    }

    for (const a of rows) {
      if (a.status === 'completado') {
        completedCount += 1;
        const price = a.service_id ? Number(serviceMap.get(a.service_id)?.price_usd || 0) : 0;
        totalUsd += price;
        const current = perBarber.get(a.barber_id) || {
          name: barberMap.get(a.barber_id)?.name || 'Barbero',
          count: 0,
          usd: 0,
        };
        current.count += 1;
        current.usd += price;
        perBarber.set(a.barber_id, current);
      } else if (a.status === 'no_show') {
        noShowCount += 1;
      }
    }

    const avgTicket = completedCount > 0 ? totalUsd / completedCount : 0;
    const totalActiveBase = completedCount + noShowCount;
    const noShowRate = totalActiveBase > 0 ? (noShowCount / totalActiveBase) * 100 : 0;

    return {
      completedCount,
      noShowCount,
      noShowRate,
      totalUsd,
      avgTicket,
      barberBreakdown: Array.from(perBarber.values()).sort((a, b) => b.usd - a.usd),
    };
  }, [rows, barbers, serviceMap, barberMap]);

  const handleExportCsv = () => {
    const headers = [
      'Fecha',
      'Hora Inicio',
      'Hora Fin',
      'Cliente',
      'WhatsApp',
      'Barbero',
      'Servicio',
      'Precio USD',
      ...(bcvRate > 0 ? ['Monto Bs (BCV)'] : []),
      'Estado',
    ];

    const dataRows = rows.map((a) => {
      const svc = a.service_id ? serviceMap.get(a.service_id) : null;
      const price = svc ? Number(svc.price_usd) : 0;
      return [
        a.appointment_date,
        formatDisplayTime(a.start_time),
        formatDisplayTime(a.end_time),
        a.client_name,
        a.client_phone,
        barberMap.get(a.barber_id)?.name || '',
        svc?.name || '',
        price.toFixed(2),
        ...(bcvRate > 0 ? [(price * bcvRate).toFixed(2)] : []),
        a.status,
      ];
    });

    downloadCsv(`caja-${shop.slug}-${range}-${getLocalDateString()}.csv`, headers, dataRows);
  };

  return (
    <div className="space-y-6">
      {/* Range & Tools Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-[#141418] border border-[#26262E] rounded-xl overflow-x-auto">
          {(
            [
              { id: 'hoy', label: 'Hoy' },
              { id: '7d', label: 'Últimos 7 días' },
              { id: '30d', label: 'Últimos 30 días' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setRange(item.id)}
              className={`min-h-[38px] px-3.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                range === item.id
                  ? 'bg-[#D4A044] text-[#0B0B0D]'
                  : 'text-[#A1A1AA] hover:text-[#F4F3EF]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={fetchRange}
            disabled={loading}
            className="inline-flex items-center justify-center min-h-[42px] min-w-[42px] rounded-xl bg-[#141418] border border-[#26262E] text-[#F4F3EF] hover:border-[#D4A044]/60 cursor-pointer"
            aria-label="Actualizar caja"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={rows.length === 0}
            className="inline-flex items-center gap-2 min-h-[42px] px-4 rounded-xl bg-[#141418] border border-[#26262E] text-xs font-semibold text-[#F4F3EF] hover:border-[#D4A044]/60 disabled:opacity-40 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-4 h-4 text-[#E5B45B]" />
            Exportar CSV
          </button>
        </div>
      </div>

      {/* BCV Rate & Commission Config */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-[#141418] border border-[#26262E] rounded-2xl p-4 sm:p-5">
        <div>
          <label htmlFor="bcv-rate" className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
            Tasa del día BCV (Bs. por $1 USD)
          </label>
          <input
            id="bcv-rate"
            type="number"
            min={0}
            step="0.01"
            value={bcvRateInput}
            onChange={(e) => setBcvRateInput(e.target.value)}
            placeholder="Ej. 52.40"
            className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#0B0B0D] border border-[#26262E] text-sm font-mono tabular-nums text-[#F4F3EF] placeholder:text-[#52525B] focus:outline-none focus:border-[#D4A044]"
          />
          <p className="text-[11px] text-[#71717A] mt-1">
            Se guarda en este dispositivo para mostrar montos en Bolívares.
          </p>
        </div>
        <div>
          <label htmlFor="comm-pct" className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
            Comisión por barbero (%)
          </label>
          <input
            id="comm-pct"
            type="number"
            min={0}
            max={100}
            step="1"
            value={commissionPctInput}
            onChange={(e) => setCommissionPctInput(e.target.value)}
            className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#0B0B0D] border border-[#26262E] text-sm font-mono tabular-nums text-[#F4F3EF] focus:outline-none focus:border-[#D4A044]"
          />
          <p className="text-[11px] text-[#71717A] mt-1">
            El restante ({Math.max(0, 100 - commissionPct)}%) corresponde a la barbería.
          </p>
        </div>
      </div>

      {error && (
        <div className="px-4 py-3 rounded-xl bg-[#EF4444]/10 border border-[#EF4444]/35 text-sm text-[#FCA5A5]">
          {error}
        </div>
      )}

      {/* Unboxed KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-5 py-5 border-y border-[#26262E]">
        <div>
          <p className="text-xs text-[#A1A1AA]">Ingresos completados</p>
          <p className="font-display text-3xl sm:text-4xl font-bold text-[#E5B45B] tabular-nums mt-1">
            {formatUsd(metrics.totalUsd)}
          </p>
          {bcvRate > 0 && (
            <p className="font-mono text-xs text-[#A1A1AA] tabular-nums mt-0.5">
              {formatBs(metrics.totalUsd, bcvRate)}
            </p>
          )}
        </div>
        <div>
          <p className="text-xs text-[#A1A1AA]">Cortes terminados</p>
          <p className="font-display text-3xl sm:text-4xl font-bold text-[#F4F3EF] tabular-nums mt-1">
            {metrics.completedCount}
          </p>
        </div>
        <div>
          <p className="text-xs text-[#A1A1AA]">Ticket promedio</p>
          <p className="font-display text-3xl sm:text-4xl font-bold text-[#F4F3EF] tabular-nums mt-1">
            {formatUsd(metrics.avgTicket)}
          </p>
          {bcvRate > 0 && (
            <p className="font-mono text-xs text-[#A1A1AA] tabular-nums mt-0.5">
              {formatBs(metrics.avgTicket, bcvRate)}
            </p>
          )}
        </div>
        <div>
          <p className="text-xs text-[#A1A1AA]">Inasistencias (no llegó)</p>
          <p className="font-display text-3xl sm:text-4xl font-bold text-[#F87171] tabular-nums mt-1">
            {metrics.noShowCount}
          </p>
          <p className="font-mono text-xs text-[#71717A] tabular-nums mt-0.5">
            {metrics.noShowRate.toFixed(0)}% tasa
          </p>
        </div>
      </div>

      {/* Breakdown by Barber */}
      <section className="bg-[#141418] border border-[#26262E] rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#26262E] flex items-center justify-between">
          <h2 className="font-display text-2xl font-bold text-[#F4F3EF]">
            Liquidación por barbero
          </h2>
          {loading && <Loader2 className="w-4 h-4 animate-spin text-[#D4A044]" />}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#26262E] text-xs text-[#A1A1AA]">
                <th className="py-3 px-5 font-medium">Barbero</th>
                <th className="py-3 px-4 font-medium text-right">Cortes</th>
                <th className="py-3 px-4 font-medium text-right">Facturado</th>
                <th className="py-3 px-4 font-medium text-right">Comisión ({commissionPct}%)</th>
                <th className="py-3 px-5 font-medium text-right">Casa</th>
              </tr>
            </thead>
            <tbody>
              {metrics.barberBreakdown.map((b) => {
                const commUsd = b.usd * (commissionPct / 100);
                const houseUsd = b.usd - commUsd;
                return (
                  <tr
                    key={b.name}
                    className="border-b border-[#26262E]/60 last:border-b-0 hover:bg-[#1C1C22]/60"
                  >
                    <td className="py-3.5 px-5 font-medium text-[#F4F3EF]">{b.name}</td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#D4D4D8]">
                      {b.count}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#F4F3EF]">
                      <div>{formatUsd(b.usd)}</div>
                      {bcvRate > 0 && (
                        <div className="text-[11px] text-[#71717A]">
                          {formatBs(b.usd, bcvRate)}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#E5B45B]">
                      <div>{formatUsd(commUsd)}</div>
                      {bcvRate > 0 && (
                        <div className="text-[11px] text-[#A1A1AA]">
                          {formatBs(commUsd, bcvRate)}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-5 text-right font-mono tabular-nums text-[#4ADE80]">
                      {formatUsd(houseUsd)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
