import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  Armchair,
  Ban,
  BarChart3,
  Calendar,
  CalendarClock,
  CheckCircle2,
  Download,
  KeyRound,
  Loader2,
  LogOut,
  MessageCircle,
  Plus,
  QrCode,
  RefreshCw,
  Settings,
  UserX,
  Wifi,
  WifiOff,
  X,
  ExternalLink,
} from 'lucide-react';
import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabase';
import {
  formatDisplayTime,
  formatReadableDate,
  getLocalDateString,
  isBarbershopOperational,
  minutesToTime,
  normalizeTimeHHMM,
  timeToMinutes,
} from '../lib/scheduling';
import { buildWhatsAppLink, formatUsd, slugifyBarbershop } from '../lib/venezuela';
import { downloadCsv } from '../lib/export';
import {
  Appointment,
  AppointmentStatus,
  Barber,
  Barbershop,
  Service,
} from '../types/database';
import { SupabaseNotice } from '../components/SupabaseNotice';
import { RevenueTab } from '../components/panel/RevenueTab';
import { SettingsTab } from '../components/panel/SettingsTab';
import { ShareQrTab } from '../components/panel/ShareQrTab';

type PanelTab = 'cola' | 'caja' | 'qr' | 'ajustes';

interface BarberPanelPageProps {
  prefillSlug?: string;
}

interface CompletedModalState {
  finishedClient: Appointment;
  barberName: string;
  nextClient: Appointment | null;
}

const STATUS_META: Record<AppointmentStatus, { label: string; className: string }> = {
  pendiente: { label: 'Pendiente', className: 'text-[#E5B45B]' },
  en_silla: { label: 'En silla', className: 'text-[#4ADE80]' },
  completado: { label: 'Completado', className: 'text-[#A1A1AA]' },
  no_show: { label: 'No llegó', className: 'text-[#F87171]' },
  bloqueado: { label: 'Bloqueado', className: 'text-[#94A3B8]' },
};

export function BarberPanelPage({ prefillSlug }: BarberPanelPageProps) {
  // Login state
  const [slugInput, setSlugInput] = useState(prefillSlug || '');
  const [pinInput, setPinInput] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');

  // Authenticated session (kept in React memory)
  const [shop, setShop] = useState<Barbershop | null>(null);
  const [barbers, setBarbers] = useState<Barber[]>([]);
  const [services, setServices] = useState<Service[]>([]);

  // Workspace filters
  const [selectedBarberId, setSelectedBarberId] = useState<string>('all');
  const [selectedDate, setSelectedDate] = useState<string>(getLocalDateString());
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [loadingQueue, setLoadingQueue] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [queueError, setQueueError] = useState('');

  // Realtime state
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [newArrivalBanner, setNewArrivalBanner] = useState<string | null>(null);
  const arrivalTimerRef = useRef<number | null>(null);

  // Active workspace tab
  const [activeTab, setActiveTab] = useState<PanelTab>('cola');

  // Reschedule modal
  const [rescheduleTarget, setRescheduleTarget] = useState<Appointment | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState('');
  const [rescheduleTime, setRescheduleTime] = useState('');
  const [rescheduleBusy, setRescheduleBusy] = useState(false);

  // Completed cut modal with direct WhatsApp links
  const [completedModal, setCompletedModal] = useState<CompletedModalState | null>(null);

  // Block / Walk-in modal
  const [blockOpen, setBlockOpen] = useState(false);
  const [blockBarberId, setBlockBarberId] = useState('');
  const [blockServiceId, setBlockServiceId] = useState('');
  const [blockDate, setBlockDate] = useState(getLocalDateString());
  const [blockStartTime, setBlockStartTime] = useState('10:00');
  const [blockDurationMin, setBlockDurationMin] = useState('30');
  const [blockClientName, setBlockClientName] = useState('');
  const [blockMode, setBlockMode] = useState<'bloqueado' | 'en_silla' | 'pendiente'>('bloqueado');
  const [blockSubmitting, setBlockSubmitting] = useState(false);
  const [blockError, setBlockError] = useState('');

  const barberMap = useMemo(() => {
    const map = new Map<string, Barber>();
    barbers.forEach((b) => map.set(b.id, b));
    return map;
  }, [barbers]);

  const serviceMap = useMemo(() => {
    const map = new Map<string, Service>();
    services.forEach((s) => map.set(s.id, s));
    return map;
  }, [services]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    if (!isSupabaseConfigured) {
      setAuthError('Falta configurar VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY.');
      return;
    }

    const cleanSlug = slugifyBarbershop(slugInput);
    if (!cleanSlug || !pinInput.trim()) {
      setAuthError('Ingresa el slug de tu barbería y tu PIN de acceso.');
      return;
    }

    setAuthLoading(true);
    try {
      const supabase = getSupabaseClient();
      const { data: shopData, error: shopErr } = await supabase
        .from('barbershops')
        .select('*')
        .eq('slug', cleanSlug)
        .maybeSingle();

      if (shopErr) throw shopErr;
      if (!shopData) {
        setAuthError('No encontramos ninguna barbería con ese slug.');
        return;
      }

      const typedShop = shopData as Barbershop;
      if (String(typedShop.access_pin).trim() !== pinInput.trim()) {
        setAuthError('PIN de acceso incorrecto.');
        return;
      }

      if (!isBarbershopOperational(typedShop)) {
        setAuthError(
          'El acceso está bloqueado porque tu barbería está suspendida o tu suscripción venció. Contacta al administrador para renovar.'
        );
        return;
      }

      const [barbersRes, servicesRes] = await Promise.all([
        supabase.from('barbers').select('*').eq('barbershop_id', typedShop.id),
        supabase.from('services').select('*').eq('barbershop_id', typedShop.id),
      ]);

      if (barbersRes.error) throw barbersRes.error;
      if (servicesRes.error) throw servicesRes.error;

      const activeBarbers = ((barbersRes.data || []) as Barber[]).filter(
        (b) => b.is_active !== false
      );
      const activeServices = ((servicesRes.data || []) as Service[]).filter(
        (s) => s.is_active !== false
      );

      setShop(typedShop);
      setBarbers(activeBarbers);
      setServices(activeServices);
      setSelectedBarberId('all');
      if (activeBarbers[0]) setBlockBarberId(activeBarbers[0].id);
      if (activeServices[0]) {
        setBlockServiceId(activeServices[0].id);
        setBlockDurationMin(String(activeServices[0].duration_min || 30));
      }
      setPinInput('');
    } catch (err: unknown) {
      setAuthError(
        err instanceof Error ? err.message : 'No pudimos verificar tu acceso.'
      );
    } finally {
      setAuthLoading(false);
    }
  };

  const fetchAppointments = useCallback(async () => {
    if (!shop || !isSupabaseConfigured) return;
    setLoadingQueue(true);
    setQueueError('');
    try {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from('appointments')
        .select('*')
        .eq('barbershop_id', shop.id)
        .eq('appointment_date', selectedDate)
        .order('start_time', { ascending: true });

      if (error) throw error;
      setAppointments((data || []) as Appointment[]);
    } catch (err: unknown) {
      setQueueError(
        err instanceof Error ? err.message : 'Error cargando citas del día.'
      );
    } finally {
      setLoadingQueue(false);
    }
  }, [shop, selectedDate]);

  useEffect(() => {
    if (shop) {
      fetchAppointments();
    }
  }, [shop, selectedDate, fetchAppointments]);

  // Supabase Realtime subscription on appointments
  useEffect(() => {
    if (!shop || !isSupabaseConfigured) return;
    const supabase = getSupabaseClient();

    const channel = supabase
      .channel(`appointments-${shop.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'appointments',
          filter: `barbershop_id=eq.${shop.id}`,
        },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const newAppt = payload.new as Appointment;
            if (newAppt.appointment_date === selectedDate) {
              setAppointments((prev) => {
                if (prev.some((a) => a.id === newAppt.id)) return prev;
                return [...prev, newAppt].sort(
                  (a, b) => timeToMinutes(a.start_time) - timeToMinutes(b.start_time)
                );
              });
              if (newAppt.status === 'pendiente') {
                setNewArrivalBanner(
                  `Nueva reserva: ${newAppt.client_name} · ${formatDisplayTime(newAppt.start_time)}`
                );
                if (arrivalTimerRef.current) window.clearTimeout(arrivalTimerRef.current);
                arrivalTimerRef.current = window.setTimeout(() => {
                  setNewArrivalBanner(null);
                }, 6000);
              }
            }
          } else if (payload.eventType === 'UPDATE') {
            const updated = payload.new as Appointment;
            if (updated.appointment_date === selectedDate) {
              setAppointments((prev) => {
                const exists = prev.some((a) => a.id === updated.id);
                if (!exists) {
                  return [...prev, updated].sort(
                    (a, b) => timeToMinutes(a.start_time) - timeToMinutes(b.start_time)
                  );
                }
                return prev
                  .map((a) => (a.id === updated.id ? updated : a))
                  .sort((a, b) => timeToMinutes(a.start_time) - timeToMinutes(b.start_time));
              });
            }
          } else if (payload.eventType === 'DELETE') {
            const removed = payload.old as { id?: string };
            if (removed?.id) {
              setAppointments((prev) => prev.filter((a) => a.id !== removed.id));
            }
          }
        }
      )
      .subscribe((status) => {
        setRealtimeConnected(status === 'SUBSCRIBED');
      });

    return () => {
      if (arrivalTimerRef.current) window.clearTimeout(arrivalTimerRef.current);
      supabase.removeChannel(channel);
      setRealtimeConnected(false);
    };
  }, [shop, selectedDate]);

  const filteredAppointments = useMemo(() => {
    const base =
      selectedBarberId === 'all'
        ? appointments
        : appointments.filter((a) => a.barber_id === selectedBarberId);
    return [...base].sort((a, b) => timeToMinutes(a.start_time) - timeToMinutes(b.start_time));
  }, [appointments, selectedBarberId]);

  const queueStats = useMemo(() => {
    let inChair = 0;
    let pending = 0;
    let done = 0;
    for (const a of filteredAppointments) {
      if (a.status === 'en_silla') inChair += 1;
      else if (a.status === 'pendiente') pending += 1;
      else if (a.status === 'completado') done += 1;
    }
    return { inChair, pending, done };
  }, [filteredAppointments]);

  const updateAppointmentStatus = async (
    appt: Appointment,
    newStatus: AppointmentStatus
  ) => {
    if (!shop || !isSupabaseConfigured) return;
    setBusyId(appt.id);
    setQueueError('');
    try {
      const supabase = getSupabaseClient();
      const { error } = await supabase
        .from('appointments')
        .update({ status: newStatus })
        .eq('id', appt.id);

      if (error) throw error;

      const updatedList = appointments.map((a) =>
        a.id === appt.id ? { ...a, status: newStatus } : a
      );
      setAppointments(updatedList);

      // Immediately open next-client WhatsApp modal when finishing a cut
      if (newStatus === 'completado') {
        const currentMins = timeToMinutes(appt.start_time);
        const sameBarberPending = updatedList
          .filter(
            (a) =>
              a.barber_id === appt.barber_id &&
              a.id !== appt.id &&
              a.status === 'pendiente'
          )
          .sort((a, b) => timeToMinutes(a.start_time) - timeToMinutes(b.start_time));

        // Prefer next appointment at or after current start_time, else earliest pending
        const nextClient =
          sameBarberPending.find((a) => timeToMinutes(a.start_time) >= currentMins) ||
          sameBarberPending[0] ||
          null;

        setCompletedModal({
          finishedClient: { ...appt, status: 'completado' },
          barberName: barberMap.get(appt.barber_id)?.name || 'Barbero',
          nextClient,
        });
      }
    } catch (err: unknown) {
      setQueueError(
        err instanceof Error ? err.message : 'No se pudo actualizar el estado de la cita.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleOpenBlockModal = () => {
    const now = new Date();
    const roundedMins = Math.ceil((now.getHours() * 60 + now.getMinutes()) / 15) * 15;
    setBlockStartTime(minutesToTime(Math.min(23 * 60, roundedMins)));
    setBlockDate(selectedDate);
    setBlockBarberId(
      selectedBarberId !== 'all' ? selectedBarberId : barbers[0]?.id || ''
    );
    setBlockClientName('');
    setBlockMode('bloqueado');
    setBlockError('');
    setBlockOpen(true);
  };

  const handleOpenReschedule = (appt: Appointment) => {
    setRescheduleTarget(appt);
    setRescheduleDate(appt.appointment_date);
    setRescheduleTime(normalizeTimeHHMM(appt.start_time));
  };

  const handleSaveReschedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rescheduleTarget || !shop || !isSupabaseConfigured) return;
    setRescheduleBusy(true);
    setQueueError('');
    try {
      const dur = Math.max(
        10,
        timeToMinutes(rescheduleTarget.end_time) - timeToMinutes(rescheduleTarget.start_time)
      );
      const newEnd = minutesToTime(timeToMinutes(rescheduleTime) + dur);
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from('appointments')
        .update({
          appointment_date: rescheduleDate,
          start_time: rescheduleTime,
          end_time: newEnd,
          status: 'pendiente',
        })
        .eq('id', rescheduleTarget.id)
        .select('*')
        .single();

      if (error) throw error;

      setAppointments((prev) => {
        if (rescheduleDate !== selectedDate) {
          return prev.filter((a) => a.id !== rescheduleTarget.id);
        }
        return prev
          .map((a) => (a.id === rescheduleTarget.id ? (data as Appointment) : a))
          .sort((a, b) => timeToMinutes(a.start_time) - timeToMinutes(b.start_time));
      });
      setRescheduleTarget(null);
    } catch (err: unknown) {
      setQueueError(err instanceof Error ? err.message : 'No se pudo reprogramar la cita.');
    } finally {
      setRescheduleBusy(false);
    }
  };

  const handleExportDayCsv = () => {
    if (!shop) return;
    downloadCsv(
      `turnos-${shop.slug}-${selectedDate}.csv`,
      ['Hora Inicio', 'Hora Fin', 'Cliente', 'WhatsApp', 'Barbero', 'Servicio', 'USD', 'Estado'],
      filteredAppointments.map((a) => {
        const svc = a.service_id ? serviceMap.get(a.service_id) : null;
        return [
          normalizeTimeHHMM(a.start_time),
          normalizeTimeHHMM(a.end_time),
          a.client_name,
          a.client_phone,
          barberMap.get(a.barber_id)?.name || '',
          svc?.name || '',
          svc ? Number(svc.price_usd).toFixed(2) : '0.00',
          STATUS_META[a.status]?.label || a.status,
        ];
      })
    );
  };

  const handleCreateBlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shop || !isSupabaseConfigured) return;
    if (!blockBarberId) {
      setBlockError('Selecciona un barbero.');
      return;
    }

    const duration = Math.max(10, Math.min(240, Number(blockDurationMin) || 30));
    const endTime = minutesToTime(timeToMinutes(blockStartTime) + duration);
    const labelName =
      blockClientName.trim() ||
      (blockMode === 'bloqueado' ? 'Hora bloqueada' : 'Cliente sin cita');

    setBlockSubmitting(true);
    setBlockError('');
    try {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from('appointments')
        .insert({
          barbershop_id: shop.id,
          barber_id: blockBarberId,
          service_id: blockMode === 'bloqueado' ? null : blockServiceId || null,
          client_name: labelName,
          client_phone: '',
          appointment_date: blockDate,
          start_time: blockStartTime,
          end_time: endTime,
          status: blockMode,
        })
        .select('*')
        .single();

      if (error) throw error;

      if (blockDate === selectedDate) {
        setAppointments((prev) => {
          const next = [...prev.filter((a) => a.id !== data.id), data as Appointment];
          return next.sort(
            (a, b) => timeToMinutes(a.start_time) - timeToMinutes(b.start_time)
          );
        });
      }
      setBlockOpen(false);
    } catch (err: unknown) {
      setBlockError(
        err instanceof Error ? err.message : 'No se pudo bloquear esa hora.'
      );
    } finally {
      setBlockSubmitting(false);
    }
  };

  if (!shop) {
    return (
      <main className="max-w-md mx-auto px-4 py-14 sm:py-20">
        <div className="bg-[#141418] border border-[#26262E] rounded-2xl p-6 sm:p-8">
          <div className="w-12 h-12 rounded-xl bg-[#D4A044]/15 border border-[#D4A044]/35 flex items-center justify-center mb-5">
            <KeyRound className="w-5 h-5 text-[#E5B45B]" />
          </div>
          <p className="text-xs font-medium text-[#E5B45B] mb-1.5">Modo Silla</p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#F4F3EF]">
            Panel del Barbero
          </h1>
          <p className="mt-2 text-sm text-[#A1A1AA]">
            Ingresa el slug de tu barbería y tu PIN de acceso para ver la cola en tiempo real.
          </p>

          <div className="mt-5">
            <SupabaseNotice compact />
          </div>

          <form onSubmit={handleLogin} className="mt-6 space-y-4">
            <div>
              <label htmlFor="panel-slug" className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                Slug de la barbería
              </label>
              <div className="flex items-center min-h-[48px] px-3.5 rounded-xl bg-[#0B0B0D] border border-[#26262E] focus-within:border-[#D4A044]">
                <span className="font-mono text-xs text-[#71717A] mr-1">/b/</span>
                <input
                  id="panel-slug"
                  type="text"
                  required
                  value={slugInput}
                  onChange={(e) => setSlugInput(e.target.value)}
                  placeholder="elite-barber"
                  className="w-full bg-transparent text-sm font-mono text-[#F4F3EF] placeholder:text-[#52525B] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="panel-pin" className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                PIN de acceso
              </label>
              <input
                id="panel-pin"
                type="password"
                inputMode="numeric"
                required
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="••••"
                className="w-full min-h-[48px] px-4 rounded-xl bg-[#0B0B0D] border border-[#26262E] font-mono text-lg tracking-widest text-[#F4F3EF] placeholder:text-[#52525B] focus:outline-none focus:border-[#D4A044]"
              />
            </div>

            {authError && (
              <div className="px-3.5 py-2.5 rounded-xl bg-[#EF4444]/10 border border-[#EF4444]/35 text-xs text-[#FCA5A5] leading-relaxed">
                {authError}
              </div>
            )}

            <button
              type="submit"
              disabled={authLoading}
              className="w-full inline-flex items-center justify-center gap-2 min-h-[50px] bg-[#D4A044] text-[#0B0B0D] font-bold text-sm rounded-xl hover:bg-[#E5B45B] active:scale-[0.98] disabled:opacity-60 transition-all cursor-pointer"
            >
              {authLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Verificando...
                </>
              ) : (
                'Entrar al panel'
              )}
            </button>
          </form>
        </div>
      </main>
    );
  }

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 pb-28">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#26262E]">
        <div>
          <div className="flex items-center gap-2.5 mb-1">
            <span className="text-xs font-medium text-[#E5B45B]">Modo Silla</span>
            <span aria-hidden="true" className="text-[#52525B]">·</span>
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                realtimeConnected ? 'text-[#4ADE80]' : 'text-[#A1A1AA]'
              }`}
            >
              {realtimeConnected ? (
                <>
                  <Wifi className="w-3.5 h-3.5" />
                  En vivo
                </>
              ) : (
                <>
                  <WifiOff className="w-3.5 h-3.5" />
                  Conectando...
                </>
              )}
            </span>
          </div>
          <h1 className="font-display text-4xl sm:text-5xl font-bold text-[#F4F3EF] leading-none">
            {shop.name}
          </h1>
        </div>

        <div className="flex items-center gap-2">
          <a
            href={`#/b/${shop.slug}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 rounded-xl bg-[#141418] border border-[#26262E] text-xs font-medium text-[#E5B45B] hover:border-[#D4A044]/60 transition-colors whitespace-nowrap"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Agenda pública
          </a>
          <button
            type="button"
            onClick={fetchAppointments}
            aria-label="Actualizar cola"
            className="inline-flex items-center justify-center min-h-[42px] min-w-[42px] rounded-xl bg-[#141418] border border-[#26262E] text-[#F4F3EF] hover:border-[#D4A044]/60 transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loadingQueue ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => {
              setShop(null);
              setAppointments([]);
            }}
            className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 rounded-xl bg-[#141418] border border-[#26262E] text-xs font-medium text-[#A1A1AA] hover:text-[#F4F3EF] transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Salir
          </button>
        </div>
      </div>

      {/* Live Arrival Notification */}
      {newArrivalBanner && (
        <div
          role="status"
          className="mt-4 px-4 py-3 rounded-xl bg-[#22C55E]/15 border border-[#22C55E]/40 text-sm font-medium text-[#86EFAC] flex items-center justify-between gap-3"
        >
          <span>{newArrivalBanner}</span>
          <button
            type="button"
            onClick={() => setNewArrivalBanner(null)}
            className="p-1 text-[#86EFAC] hover:text-[#F4F3EF] cursor-pointer"
            aria-label="Cerrar aviso"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Workspace Tool Tabs */}
      <nav
        aria-label="Herramientas del panel"
        className="mt-5 flex items-center gap-1.5 p-1 bg-[#141418] border border-[#26262E] rounded-xl overflow-x-auto"
      >
        {(
          [
            { id: 'cola', label: 'Cola en vivo', icon: Armchair },
            { id: 'caja', label: 'Caja y BCV', icon: BarChart3 },
            { id: 'qr', label: 'QR y Enlace', icon: QrCode },
            { id: 'ajustes', label: 'Ajustes', icon: Settings },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center justify-center gap-2 min-h-[42px] px-4 text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer flex-1 sm:flex-none ${
                active
                  ? 'bg-[#D4A044] text-[#0B0B0D]'
                  : 'text-[#A1A1AA] hover:text-[#F4F3EF] hover:bg-[#1C1C22]'
              }`}
            >
              <Icon className="w-4 h-4" />
              {tab.label}
            </button>
          );
        })}
      </nav>

      {activeTab === 'caja' && (
        <div className="mt-6">
          <RevenueTab shop={shop} barbers={barbers} services={services} />
        </div>
      )}

      {activeTab === 'qr' && (
        <div className="mt-6">
          <ShareQrTab shop={shop} />
        </div>
      )}

      {activeTab === 'ajustes' && (
        <div className="mt-6">
          <SettingsTab
            shop={shop}
            barbers={barbers}
            services={services}
            onShopUpdated={(updated) => setShop(updated)}
            onBarbersUpdated={(updated) => setBarbers(updated)}
            onServicesUpdated={(updated) => setServices(updated)}
          />
        </div>
      )}

      {activeTab === 'cola' && (
        <>
          {/* Controls: Barber Selector & Date Picker */}
          <div className="mt-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center gap-1.5 p-1 bg-[#141418] border border-[#26262E] rounded-xl overflow-x-auto">
              <button
                type="button"
                onClick={() => setSelectedBarberId('all')}
                className={`min-h-[38px] px-3.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedBarberId === 'all'
                    ? 'bg-[#D4A044] text-[#0B0B0D]'
                    : 'text-[#A1A1AA] hover:text-[#F4F3EF]'
                }`}
              >
                Todos los barberos
              </button>
              {barbers.map((barber) => (
                <button
                  key={barber.id}
                  type="button"
                  onClick={() => setSelectedBarberId(barber.id)}
                  className={`min-h-[38px] px-3.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    selectedBarberId === barber.id
                      ? 'bg-[#D4A044] text-[#0B0B0D]'
                      : 'text-[#A1A1AA] hover:text-[#F4F3EF]'
                  }`}
                >
                  {barber.name}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleExportDayCsv}
                disabled={filteredAppointments.length === 0}
                aria-label="Exportar CSV del día"
                className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-xl bg-[#141418] border border-[#26262E] text-[#E5B45B] hover:border-[#D4A044]/60 disabled:opacity-40 cursor-pointer"
              >
                <Download className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setSelectedDate(getLocalDateString())}
                className={`min-h-[44px] px-3.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  selectedDate === getLocalDateString()
                    ? 'bg-[#1C1C22] border-[#D4A044] text-[#E5B45B]'
                    : 'bg-[#141418] border-[#26262E] text-[#A1A1AA] hover:text-[#F4F3EF]'
                }`}
              >
                Hoy
              </button>
              <div className="relative">
                <Calendar className="w-4 h-4 text-[#A1A1AA] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => {
                    if (e.target.value) setSelectedDate(e.target.value);
                  }}
                  aria-label="Fecha de la cola"
                  className="min-h-[44px] pl-9 pr-3 rounded-xl bg-[#141418] border border-[#26262E] text-xs font-mono text-[#F4F3EF] focus:outline-none focus:border-[#D4A044]"
                />
              </div>
            </div>
          </div>

      {/* Compact Day Counts */}
      <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#A1A1AA]">
        <span>
          En silla:{' '}
          <strong className="font-mono tabular-nums text-[#4ADE80]">{queueStats.inChair}</strong>
        </span>
        <span aria-hidden="true">·</span>
        <span>
          Pendientes:{' '}
          <strong className="font-mono tabular-nums text-[#E5B45B]">{queueStats.pending}</strong>
        </span>
        <span aria-hidden="true">·</span>
        <span>
          Completados:{' '}
          <strong className="font-mono tabular-nums text-[#F4F3EF]">{queueStats.done}</strong>
        </span>
        <span aria-hidden="true">·</span>
        <span className="capitalize">{formatReadableDate(selectedDate)}</span>
      </div>

      {queueError && (
        <div className="mt-4 px-4 py-3 rounded-xl bg-[#EF4444]/10 border border-[#EF4444]/35 text-sm text-[#FCA5A5]">
          {queueError}
        </div>
      )}

      {/* Chronological Queue */}
      <section className="mt-6 space-y-3">
        {loadingQueue && appointments.length === 0 ? (
          <div className="py-16 flex flex-col items-center justify-center text-[#A1A1AA]">
            <Loader2 className="w-6 h-6 animate-spin text-[#D4A044] mb-3" />
            <p className="text-sm">Cargando cola de turnos...</p>
          </div>
        ) : filteredAppointments.length === 0 ? (
          <div className="py-16 px-4 text-center bg-[#141418] border border-[#26262E] rounded-2xl">
            <Armchair className="w-8 h-8 text-[#52525B] mx-auto mb-3" />
            <p className="font-display text-2xl font-bold text-[#F4F3EF]">
              Sin turnos para esta fecha
            </p>
            <p className="mt-1.5 text-sm text-[#A1A1AA]">
              Las reservas nuevas aparecerán aquí automáticamente en tiempo real.
            </p>
          </div>
        ) : (
          filteredAppointments.map((appt) => {
            const barber = barberMap.get(appt.barber_id);
            const service = appt.service_id ? serviceMap.get(appt.service_id) : null;
            const statusMeta = STATUS_META[appt.status] || STATUS_META.pendiente;
            const busy = busyId === appt.id;
            const isDimmed = appt.status === 'completado' || appt.status === 'no_show';

            return (
              <article
                key={appt.id}
                className={`rounded-2xl border p-4 sm:p-5 transition-colors ${
                  appt.status === 'en_silla'
                    ? 'bg-[#22C55E]/[0.07] border-[#22C55E]/45'
                    : appt.status === 'bloqueado'
                    ? 'bg-[#141418]/70 border-[#26262E]'
                    : isDimmed
                    ? 'bg-[#141418]/50 border-[#26262E]/70 opacity-75'
                    : 'bg-[#141418] border-[#26262E]'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  {/* Time + Info */}
                  <div className="flex items-start gap-4 min-w-0">
                    <div className="shrink-0 w-20 text-left">
                      <p className="font-display text-3xl font-bold leading-none tabular-nums text-[#E5B45B]">
                        {formatDisplayTime(appt.start_time).replace(' ', '')}
                      </p>
                      <p className="font-mono text-[11px] text-[#71717A] tabular-nums mt-1">
                        {normalizeTimeHHMM(appt.start_time)}–{normalizeTimeHHMM(appt.end_time)}
                      </p>
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                        <h2 className="text-lg font-bold text-[#F4F3EF] truncate">
                          {appt.client_name}
                        </h2>
                        <span className={`text-xs font-semibold ${statusMeta.className}`}>
                          {statusMeta.label}
                        </span>
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-[#A1A1AA]">
                        <span>{barber?.name || 'Barbero'}</span>
                        {service && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{service.name}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums text-[#E5B45B]">
                              {formatUsd(service.price_usd)}
                            </span>
                          </>
                        )}
                        {appt.client_phone && (
                          <>
                            <span aria-hidden="true">·</span>
                            <a
                              href={buildWhatsAppLink(
                                appt.client_phone,
                                `¡Hola ${appt.client_name}! Te escribimos desde ${shop.name} sobre tu turno de las ${formatDisplayTime(appt.start_time)}.`
                              )}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="font-mono text-[#86EFAC] hover:underline"
                            >
                              {appt.client_phone}
                            </a>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Large One-Touch Controls */}
                  <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
                    {appt.status === 'pendiente' && (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => updateAppointmentStatus(appt, 'en_silla')}
                          className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 min-h-[48px] px-4 rounded-xl bg-[#D4A044] text-[#0B0B0D] text-xs font-bold hover:bg-[#E5B45B] disabled:opacity-50 active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap"
                        >
                          <Armchair className="w-4 h-4" />
                          En silla
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => updateAppointmentStatus(appt, 'completado')}
                          className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 min-h-[48px] px-4 rounded-xl bg-[#22C55E] text-[#0B0B0D] text-xs font-bold hover:bg-[#34D399] disabled:opacity-50 active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          Terminar corte
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => updateAppointmentStatus(appt, 'no_show')}
                          className="inline-flex items-center justify-center gap-1.5 min-h-[48px] px-3.5 rounded-xl bg-[#1C1C22] border border-[#26262E] text-xs font-medium text-[#FCA5A5] hover:border-[#EF4444]/50 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <UserX className="w-4 h-4" />
                          No llegó
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenReschedule(appt)}
                          aria-label={`Reprogramar cita de ${appt.client_name}`}
                          className="inline-flex items-center justify-center min-h-[48px] min-w-[44px] rounded-xl bg-[#1C1C22] border border-[#26262E] text-[#A1A1AA] hover:text-[#E5B45B] hover:border-[#D4A044]/60 transition-colors cursor-pointer"
                        >
                          <CalendarClock className="w-4 h-4" />
                        </button>
                        {appt.client_phone && (
                          <a
                            href={buildWhatsAppLink(
                              appt.client_phone,
                              `¡Hola ${appt.client_name}! Confirmamos tu turno en ${shop.name} hoy a las ${formatDisplayTime(appt.start_time)} con ${barber?.name || 'nuestro barbero'}. ¡Te esperamos!`
                            )}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Confirmar por WhatsApp a ${appt.client_name}`}
                            className="inline-flex items-center justify-center min-h-[48px] min-w-[44px] rounded-xl bg-[#1C1C22] border border-[#26262E] text-[#86EFAC] hover:border-[#22C55E]/60 transition-colors"
                          >
                            <MessageCircle className="w-4 h-4" />
                          </a>
                        )}
                      </>
                    )}

                    {appt.status === 'en_silla' && (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => updateAppointmentStatus(appt, 'completado')}
                          className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 min-h-[48px] px-5 rounded-xl bg-[#22C55E] text-[#0B0B0D] text-sm font-bold hover:bg-[#34D399] disabled:opacity-50 active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          Terminar corte
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => updateAppointmentStatus(appt, 'no_show')}
                          className="inline-flex items-center justify-center gap-1.5 min-h-[48px] px-3.5 rounded-xl bg-[#1C1C22] border border-[#26262E] text-xs font-medium text-[#FCA5A5] hover:border-[#EF4444]/50 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <UserX className="w-4 h-4" />
                          No llegó
                        </button>
                      </>
                    )}

                    {appt.status === 'bloqueado' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => updateAppointmentStatus(appt, 'no_show')}
                        className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-[#1C1C22] border border-[#26262E] text-xs font-medium text-[#E5B45B] hover:border-[#D4A044]/60 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Ban className="w-4 h-4" />
                        Liberar hora
                      </button>
                    )}

                    {appt.status === 'completado' && appt.client_phone && (
                      <a
                        href={buildWhatsAppLink(
                          appt.client_phone,
                          `¡Gracias por visitarnos hoy en ${shop.name}, ${appt.client_name}! Esperamos verte pronto.`
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3.5 rounded-xl bg-[#1C1C22] border border-[#26262E] text-xs font-medium text-[#86EFAC] hover:border-[#22C55E]/50 transition-colors whitespace-nowrap"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        Agradecer
                      </a>
                    )}
                  </div>
                </div>
              </article>
            );
          })
        )}
      </section>

          {/* Floating Action Button: Bloquear hora / Cliente sin cita */}
          <button
            type="button"
            onClick={handleOpenBlockModal}
            className="fixed bottom-5 right-4 sm:right-6 z-30 inline-flex items-center gap-2 min-h-[54px] px-5 rounded-full bg-[#D4A044] text-[#0B0B0D] font-bold text-sm shadow-xl shadow-black/60 hover:bg-[#E5B45B] active:scale-[0.97] transition-all cursor-pointer"
          >
            <Plus className="w-5 h-5" />
            <span>Bloquear hora / Cliente sin cita</span>
          </button>
        </>
      )}

      {/* Modal: Reprogramar cita */}
      {rescheduleTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-sm bg-[#141418] border-t sm:border border-[#26262E] rounded-t-3xl sm:rounded-2xl p-6">
            <div className="flex items-start justify-between gap-4 mb-4">
              <div>
                <p className="text-xs font-medium text-[#E5B45B]">Reprogramar turno</p>
                <h2 className="font-display text-2xl font-bold text-[#F4F3EF]">
                  {rescheduleTarget.client_name}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setRescheduleTarget(null)}
                aria-label="Cerrar"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#A1A1AA] hover:text-[#F4F3EF] hover:bg-[#1C1C22] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveReschedule} className="space-y-4">
              <div>
                <label htmlFor="resched-date" className="block text-xs text-[#A1A1AA] mb-1">
                  Nueva fecha
                </label>
                <input
                  id="resched-date"
                  type="date"
                  required
                  value={rescheduleDate}
                  onChange={(e) => setRescheduleDate(e.target.value)}
                  className="w-full min-h-[46px] px-3 rounded-xl bg-[#0B0B0D] border border-[#26262E] text-sm font-mono text-[#F4F3EF] focus:outline-none focus:border-[#D4A044]"
                />
              </div>
              <div>
                <label htmlFor="resched-time" className="block text-xs text-[#A1A1AA] mb-1">
                  Nueva hora
                </label>
                <input
                  id="resched-time"
                  type="time"
                  required
                  value={rescheduleTime}
                  onChange={(e) => setRescheduleTime(e.target.value)}
                  className="w-full min-h-[46px] px-3 rounded-xl bg-[#0B0B0D] border border-[#26262E] text-sm font-mono text-[#F4F3EF] focus:outline-none focus:border-[#D4A044]"
                />
              </div>
              <button
                type="submit"
                disabled={rescheduleBusy}
                className="w-full min-h-[50px] bg-[#D4A044] text-[#0B0B0D] font-bold text-sm rounded-xl hover:bg-[#E5B45B] disabled:opacity-60 cursor-pointer"
              >
                {rescheduleBusy ? 'Guardando...' : 'Guardar nuevo horario'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Finished Cut -> Direct WhatsApp link to NEXT client */}
      {completedModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-md bg-[#141418] border-t sm:border border-[#26262E] rounded-t-3xl sm:rounded-2xl p-6">
            <div className="w-10 h-1 bg-[#3F3F46] rounded-full mx-auto mb-5 sm:hidden" />

            <div className="flex items-start justify-between gap-4 mb-4">
              <div>
                <p className="text-xs font-semibold text-[#4ADE80]">Corte terminado</p>
                <h2 className="font-display text-3xl font-bold text-[#F4F3EF] mt-0.5">
                  {completedModal.nextClient
                    ? 'Avisa al siguiente cliente'
                    : 'Cola al día'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setCompletedModal(null)}
                aria-label="Cerrar"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#A1A1AA] hover:text-[#F4F3EF] hover:bg-[#1C1C22] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {completedModal.nextClient ? (
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-[#0B0B0D] border border-[#D4A044]/40">
                  <p className="text-xs text-[#A1A1AA]">
                    Siguiente turno pendiente · {completedModal.barberName}
                  </p>
                  <div className="mt-1.5 flex items-baseline justify-between gap-3">
                    <p className="text-lg font-bold text-[#F4F3EF] truncate">
                      {completedModal.nextClient.client_name}
                    </p>
                    <span className="font-display text-2xl font-bold text-[#E5B45B] tabular-nums shrink-0">
                      {formatDisplayTime(completedModal.nextClient.start_time)}
                    </span>
                  </div>
                  <p className="mt-2.5 text-xs text-[#A1A1AA] leading-relaxed">
                    “¡Hola {completedModal.nextClient.client_name}! Ya terminé el corte anterior en {shop.name}. Ya estoy disponible y te toca tu turno de las {formatDisplayTime(completedModal.nextClient.start_time)}. ¡Vente para acá!”
                  </p>
                </div>

                {completedModal.nextClient.client_phone ? (
                  <a
                    href={buildWhatsAppLink(
                      completedModal.nextClient.client_phone,
                      `¡Hola ${completedModal.nextClient.client_name}! Ya terminé el corte anterior en ${shop.name}. Ya estoy disponible y te toca tu turno de las ${formatDisplayTime(completedModal.nextClient.start_time)}. ¡Vente para acá!`
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setCompletedModal(null)}
                    className="w-full inline-flex items-center justify-center gap-2 min-h-[54px] px-5 bg-[#22C55E] text-[#0B0B0D] font-bold text-sm rounded-xl hover:bg-[#34D399] transition-colors"
                  >
                    <MessageCircle className="w-5 h-5" />
                    Avisar a {completedModal.nextClient.client_name} por WhatsApp
                  </a>
                ) : (
                  <p className="text-xs text-[#E5B45B]">
                    El siguiente turno fue registrado sin número de WhatsApp.
                  </p>
                )}
              </div>
            ) : (
              <p className="text-sm text-[#A1A1AA] leading-relaxed mb-5">
                No tienes más clientes pendientes en cola para {completedModal.barberName} hoy.
              </p>
            )}

            {/* Secondary link: Thank the client just served */}
            {completedModal.finishedClient.client_phone && (
              <a
                href={buildWhatsAppLink(
                  completedModal.finishedClient.client_phone,
                  `¡Gracias por venir a ${shop.name}, ${completedModal.finishedClient.client_name}! Fue un gusto atenderte. ¡Nos vemos en tu próximo corte!`
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 w-full inline-flex items-center justify-center gap-2 min-h-[48px] px-5 bg-[#1C1C22] border border-[#26262E] text-[#F4F3EF] font-medium text-sm rounded-xl hover:border-[#22C55E]/50 transition-colors"
              >
                <MessageCircle className="w-4 h-4 text-[#86EFAC]" />
                Enviar agradecimiento a {completedModal.finishedClient.client_name}
              </a>
            )}

            <button
              type="button"
              onClick={() => setCompletedModal(null)}
              className="mt-3 w-full min-h-[46px] text-sm font-medium text-[#A1A1AA] hover:text-[#F4F3EF] transition-colors cursor-pointer"
            >
              Volver a la cola
            </button>
          </div>
        </div>
      )}

      {/* Modal: Bloquear hora / Cliente sin cita */}
      {blockOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-md bg-[#141418] border-t sm:border border-[#26262E] rounded-t-3xl sm:rounded-2xl p-6 max-h-[90dvh] overflow-y-auto">
            <div className="w-10 h-1 bg-[#3F3F46] rounded-full mx-auto mb-5 sm:hidden" />

            <div className="flex items-start justify-between gap-4 mb-5">
              <div>
                <p className="text-xs font-medium text-[#E5B45B]">Control manual</p>
                <h2 className="font-display text-3xl font-bold text-[#F4F3EF]">
                  Bloquear hora / Cliente sin cita
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setBlockOpen(false)}
                aria-label="Cerrar"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#A1A1AA] hover:text-[#F4F3EF] hover:bg-[#1C1C22] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateBlock} className="space-y-4">
              {/* Type toggle */}
              <div className="grid grid-cols-3 gap-1.5 p-1 bg-[#0B0B0D] border border-[#26262E] rounded-xl">
                {(
                  [
                    { id: 'bloqueado', label: 'Bloquear' },
                    { id: 'en_silla', label: 'En silla ya' },
                    { id: 'pendiente', label: 'Sin cita' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setBlockMode(opt.id)}
                    className={`min-h-[38px] text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                      blockMode === opt.id
                        ? 'bg-[#D4A044] text-[#0B0B0D]'
                        : 'text-[#A1A1AA] hover:text-[#F4F3EF]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div>
                <label htmlFor="block-barber" className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                  Barbero
                </label>
                <select
                  id="block-barber"
                  value={blockBarberId}
                  onChange={(e) => setBlockBarberId(e.target.value)}
                  className="w-full min-h-[46px] px-3 rounded-xl bg-[#0B0B0D] border border-[#26262E] text-sm text-[#F4F3EF] focus:outline-none focus:border-[#D4A044]"
                >
                  {barbers.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>

              {blockMode !== 'bloqueado' && services.length > 0 && (
                <div>
                  <label htmlFor="block-service" className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                    Servicio
                  </label>
                  <select
                    id="block-service"
                    value={blockServiceId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setBlockServiceId(id);
                      const svc = services.find((s) => s.id === id);
                      if (svc) setBlockDurationMin(String(svc.duration_min));
                    }}
                    className="w-full min-h-[46px] px-3 rounded-xl bg-[#0B0B0D] border border-[#26262E] text-sm text-[#F4F3EF] focus:outline-none focus:border-[#D4A044]"
                  >
                    {services.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.duration_min} min · {formatUsd(s.price_usd)})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-3 sm:col-span-1">
                  <label htmlFor="block-date" className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                    Fecha
                  </label>
                  <input
                    id="block-date"
                    type="date"
                    value={blockDate}
                    onChange={(e) => setBlockDate(e.target.value)}
                    className="w-full min-h-[46px] px-2.5 rounded-xl bg-[#0B0B0D] border border-[#26262E] text-xs font-mono text-[#F4F3EF] focus:outline-none focus:border-[#D4A044]"
                  />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label htmlFor="block-time" className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                    Hora inicio
                  </label>
                  <input
                    id="block-time"
                    type="time"
                    required
                    value={blockStartTime}
                    onChange={(e) => setBlockStartTime(e.target.value)}
                    className="w-full min-h-[46px] px-2.5 rounded-xl bg-[#0B0B0D] border border-[#26262E] text-sm font-mono text-[#F4F3EF] focus:outline-none focus:border-[#D4A044]"
                  />
                </div>
                <div className="col-span-1">
                  <label htmlFor="block-dur" className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                    Minutos
                  </label>
                  <input
                    id="block-dur"
                    type="number"
                    min={10}
                    max={240}
                    step={5}
                    value={blockDurationMin}
                    onChange={(e) => setBlockDurationMin(e.target.value)}
                    className="w-full min-h-[46px] px-2.5 rounded-xl bg-[#0B0B0D] border border-[#26262E] text-sm font-mono tabular-nums text-[#F4F3EF] focus:outline-none focus:border-[#D4A044]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="block-name" className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                  {blockMode === 'bloqueado' ? 'Motivo (opcional)' : 'Nombre del cliente'}
                </label>
                <input
                  id="block-name"
                  type="text"
                  value={blockClientName}
                  onChange={(e) => setBlockClientName(e.target.value)}
                  placeholder={
                    blockMode === 'bloqueado'
                      ? 'Ej. Diligencia / Descanso'
                      : 'Ej. José (llegó directo)'
                  }
                  className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#0B0B0D] border border-[#26262E] text-sm text-[#F4F3EF] placeholder:text-[#52525B] focus:outline-none focus:border-[#D4A044]"
                />
              </div>

              {blockError && <p className="text-xs text-[#F87171]">{blockError}</p>}

              <button
                type="submit"
                disabled={blockSubmitting}
                className="w-full inline-flex items-center justify-center gap-2 min-h-[50px] bg-[#D4A044] text-[#0B0B0D] font-bold text-sm rounded-xl hover:bg-[#E5B45B] disabled:opacity-60 transition-colors cursor-pointer"
              >
                {blockSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Guardando...
                  </>
                ) : blockMode === 'bloqueado' ? (
                  'Bloquear este horario'
                ) : (
                  'Agregar cliente a la cola'
                )}
              </button>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
