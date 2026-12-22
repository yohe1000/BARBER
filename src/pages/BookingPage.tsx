import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  ArrowLeft,
  CalendarDays,
  CalendarPlus,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Loader2,
  MapPin,
  MessageCircle,
  Scissors,
  User,
  Ban,
} from 'lucide-react';
import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabase';
import { downloadIcsEvent } from '../lib/export';
import {
  calculateAvailableSlots,
  formatDisplayTime,
  formatReadableDate,
  getLocalDateString,
  getTomorrowDateString,
  isBarbershopOperational,
  TimeSlot,
} from '../lib/scheduling';
import { buildWhatsAppLink, formatUsd } from '../lib/venezuela';
import { navigateTo } from '../lib/router';
import { Appointment, Barber, Barbershop, Service } from '../types/database';
import { SupabaseNotice } from '../components/SupabaseNotice';

interface BookingPageProps {
  slug: string;
}

interface ConfirmedTicket {
  id: string;
  shopName: string;
  shopPhone: string;
  shopAddress: string | null;
  barberName: string;
  serviceName: string;
  durationMin: number;
  priceUsd: number;
  date: string;
  startTime: string;
  endTime: string;
  clientName: string;
  clientPhone: string;
}

export function BookingPage({ slug }: BookingPageProps) {
  const [loading, setLoading] = useState(true);
  const [shop, setShop] = useState<Barbershop | null>(null);
  const [barbers, setBarbers] = useState<Barber[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [unavailableReason, setUnavailableReason] = useState<string | null>(null);

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [selectedBarberId, setSelectedBarberId] = useState<string>('');
  const [selectedServiceId, setSelectedServiceId] = useState<string>('');
  const [selectedDate, setSelectedDate] = useState<string>(getLocalDateString());
  const [selectedSlot, setSelectedSlot] = useState<TimeSlot | null>(null);

  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);

  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [ticket, setTicket] = useState<ConfirmedTicket | null>(null);
  const [refCopied, setRefCopied] = useState(false);

  const todayStr = getLocalDateString();
  const tomorrowStr = getTomorrowDateString();

  // Load barbershop, barbers, and services
  useEffect(() => {
    let active = true;
    async function loadShop() {
      if (!isSupabaseConfigured) {
        if (active) {
          setUnavailableReason('missing_env');
          setLoading(false);
        }
        return;
      }

      setLoading(true);
      setUnavailableReason(null);
      setShop(null);
      setTicket(null);
      setStep(1);

      try {
        const supabase = getSupabaseClient();
        const { data: shopData, error: shopErr } = await supabase
          .from('barbershops')
          .select('*')
          .eq('slug', slug)
          .maybeSingle();

        if (shopErr) throw shopErr;

        if (!shopData) {
          if (active) setUnavailableReason('Esta agenda no está disponible en este momento.');
          return;
        }

        const typedShop = shopData as Barbershop;
        if (!isBarbershopOperational(typedShop)) {
          if (active) setUnavailableReason('Esta agenda no está disponible en este momento.');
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

        if (active) {
          setShop(typedShop);
          setBarbers(activeBarbers);
          setServices(activeServices);
          if (activeBarbers.length === 1) setSelectedBarberId(activeBarbers[0].id);
          if (activeServices.length === 1) setSelectedServiceId(activeServices[0].id);
        }
      } catch (err: unknown) {
        console.error('Error loading barbershop:', err);
        if (active) {
          setUnavailableReason('Esta agenda no está disponible en este momento.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    loadShop();
    return () => {
      active = false;
    };
  }, [slug]);

  const fetchAppointmentsForDate = useCallback(async () => {
    if (!shop || !selectedBarberId || !selectedDate || !isSupabaseConfigured) return;
    setLoadingSlots(true);
    try {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from('appointments')
        .select('*')
        .eq('barbershop_id', shop.id)
        .eq('barber_id', selectedBarberId)
        .eq('appointment_date', selectedDate)
        .in('status', ['pendiente', 'en_silla', 'bloqueado']);

      if (error) throw error;
      setAppointments((data || []) as Appointment[]);
    } catch (err) {
      console.error('Error fetching slots:', err);
      setAppointments([]);
    } finally {
      setLoadingSlots(false);
    }
  }, [shop, selectedBarberId, selectedDate]);

  useEffect(() => {
    if (step === 2 && shop && selectedBarberId && selectedDate) {
      setSelectedSlot(null);
      fetchAppointmentsForDate();
    }
  }, [step, shop, selectedBarberId, selectedDate, fetchAppointmentsForDate]);

  const selectedBarber = useMemo(
    () => barbers.find((b) => b.id === selectedBarberId) || null,
    [barbers, selectedBarberId]
  );

  const selectedService = useMemo(
    () => services.find((s) => s.id === selectedServiceId) || null,
    [services, selectedServiceId]
  );

  const availableSlots = useMemo(() => {
    if (!shop || !selectedBarber || !selectedService) return [];
    return calculateAvailableSlots({
      openTime: shop.open_time,
      closeTime: shop.close_time,
      breakStart: shop.break_start,
      breakEnd: shop.break_end,
      slotIntervalMin: shop.slot_interval_min || 30,
      serviceDurationMin: selectedService.duration_min || 30,
      selectedDate,
      appointments,
      barberId: selectedBarber.id,
    });
  }, [shop, selectedBarber, selectedService, selectedDate, appointments]);

  const handleConfirmBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');

    if (!shop || !selectedBarber || !selectedService || !selectedSlot) {
      setSubmitError('Faltan datos de tu cita. Vuelve a seleccionar barbero, servicio y hora.');
      return;
    }
    if (clientName.trim().length < 2) {
      setSubmitError('Escribe tu nombre para reservar.');
      return;
    }
    const digitsOnly = clientPhone.replace(/\D/g, '');
    if (digitsOnly.length < 10) {
      setSubmitError('Ingresa un número de WhatsApp válido (ej. 04141234567).');
      return;
    }

    setSubmitting(true);
    try {
      const supabase = getSupabaseClient();

      // Double-check collisions right before inserting
      const { data: latestBusy } = await supabase
        .from('appointments')
        .select('*')
        .eq('barbershop_id', shop.id)
        .eq('barber_id', selectedBarber.id)
        .eq('appointment_date', selectedDate)
        .in('status', ['pendiente', 'en_silla', 'bloqueado']);

      const stillFree = calculateAvailableSlots({
        openTime: shop.open_time,
        closeTime: shop.close_time,
        breakStart: shop.break_start,
        breakEnd: shop.break_end,
        slotIntervalMin: shop.slot_interval_min || 30,
        serviceDurationMin: selectedService.duration_min || 30,
        selectedDate,
        appointments: (latestBusy || []) as Appointment[],
        barberId: selectedBarber.id,
      }).some((s) => s.start_time === selectedSlot.start_time);

      if (!stillFree) {
        setSubmitError(
          'Ese turno acaba de ser ocupado por otro cliente. Elige otra hora disponible.'
        );
        setAppointments((latestBusy || []) as Appointment[]);
        setSelectedSlot(null);
        setStep(2);
        setSubmitting(false);
        return;
      }

      const { data: inserted, error: insertErr } = await supabase
        .from('appointments')
        .insert({
          barbershop_id: shop.id,
          barber_id: selectedBarber.id,
          service_id: selectedService.id,
          client_name: clientName.trim(),
          client_phone: clientPhone.trim(),
          appointment_date: selectedDate,
          start_time: selectedSlot.start_time,
          end_time: selectedSlot.end_time,
          status: 'pendiente',
        })
        .select('id')
        .single();

      if (insertErr) throw insertErr;

      setTicket({
        id: inserted.id,
        shopName: shop.name,
        shopPhone: shop.phone,
        shopAddress: shop.address,
        barberName: selectedBarber.name,
        serviceName: selectedService.name,
        durationMin: selectedService.duration_min,
        priceUsd: selectedService.price_usd,
        date: selectedDate,
        startTime: selectedSlot.start_time,
        endTime: selectedSlot.end_time,
        clientName: clientName.trim(),
        clientPhone: clientPhone.trim(),
      });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err: unknown) {
      setSubmitError(
        err instanceof Error ? err.message : 'No pudimos confirmar tu turno. Intenta de nuevo.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const resetBooking = () => {
    setTicket(null);
    setSelectedSlot(null);
    setClientName('');
    setClientPhone('');
    setStep(1);
    setSubmitError('');
  };

  if (loading) {
    return (
      <main className="min-h-[100dvh] flex flex-col items-center justify-center bg-[#0B0B0D] px-4">
        <Loader2 className="w-7 h-7 animate-spin text-[#D4A044] mb-3" />
        <p className="text-sm text-[#A1A1AA]">Cargando agenda...</p>
      </main>
    );
  }

  if (unavailableReason === 'missing_env') {
    return (
      <main className="max-w-lg mx-auto px-4 py-16">
        <SupabaseNotice />
        <button
          type="button"
          onClick={() => navigateTo('/')}
          className="mt-6 inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl bg-[#141418] border border-[#26262E] text-sm text-[#F4F3EF] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Volver al inicio
        </button>
      </main>
    );
  }

  if (unavailableReason || !shop) {
    return (
      <main className="min-h-[100dvh] flex flex-col items-center justify-center bg-[#0B0B0D] px-4 py-16 text-center">
        <div className="max-w-md w-full bg-[#141418] border border-[#26262E] rounded-2xl p-8">
          <div className="w-14 h-14 mx-auto rounded-full bg-[#1C1C22] border border-[#26262E] flex items-center justify-center mb-5">
            <Ban className="w-6 h-6 text-[#A1A1AA]" />
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#F4F3EF]">
            Esta agenda no está disponible en este momento
          </h1>
          <p className="mt-3 text-sm text-[#A1A1AA] leading-relaxed">
            Es posible que el enlace no exista o que la suscripción de esta barbería se encuentre pausada temporalmente.
          </p>
          <button
            type="button"
            onClick={() => navigateTo('/')}
            className="mt-7 inline-flex items-center justify-center gap-2 min-h-[46px] px-6 rounded-xl bg-[#1C1C22] border border-[#26262E] text-sm font-medium text-[#F4F3EF] hover:border-[#D4A044]/60 transition-colors cursor-pointer"
          >
            Ir al inicio
          </button>
        </div>
      </main>
    );
  }

  // Confirmed Visual Ticket
  if (ticket) {
    const confirmMsg = `¡Hola ${ticket.shopName}! Acabo de reservar mi turno:\n• Cliente: ${ticket.clientName}\n• Fecha: ${formatReadableDate(ticket.date)}\n• Hora: ${formatDisplayTime(ticket.startTime)}\n• Barbero: ${ticket.barberName}\n• Servicio: ${ticket.serviceName} (${formatUsd(ticket.priceUsd)})`;
    const waShopLink = buildWhatsAppLink(ticket.shopPhone, confirmMsg);

    return (
      <main className="min-h-[100dvh] bg-[#0B0B0D] px-4 py-10 sm:py-16">
        <div className="max-w-md mx-auto">
          <div className="text-center mb-6">
            <div className="w-14 h-14 mx-auto rounded-full bg-[#22C55E]/15 border border-[#22C55E]/40 flex items-center justify-center mb-4">
              <CheckCircle2 className="w-7 h-7 text-[#4ADE80]" />
            </div>
            <p className="text-xs font-medium text-[#4ADE80]">Reserva confirmada</p>
            <h1 className="font-display text-4xl font-bold text-[#F4F3EF] mt-1">
              Tu turno está listo
            </h1>
          </div>

          {/* Visual Ticket Card */}
          <div className="bg-[#141418] border border-[#D4A044]/50 rounded-2xl overflow-hidden">
            <div className="bg-[#D4A044] text-[#0B0B0D] px-6 py-4 flex items-center justify-between">
              <div>
                <p className="text-[11px] font-semibold opacity-80">Ticket de Turno</p>
                <p className="font-display text-2xl font-bold leading-tight">{ticket.shopName}</p>
              </div>
              <Scissors className="w-6 h-6 shrink-0" />
            </div>

            <div className="p-6">
              <div className="grid grid-cols-2 gap-4 pb-5 border-b border-dashed border-[#3F3F46]">
                <div>
                  <p className="text-xs text-[#71717A]">Fecha</p>
                  <p className="text-sm font-semibold text-[#F4F3EF] mt-0.5 capitalize">
                    {formatReadableDate(ticket.date)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-[#71717A]">Hora</p>
                  <p className="font-display text-3xl font-bold text-[#E5B45B] tabular-nums leading-none mt-0.5">
                    {formatDisplayTime(ticket.startTime)}
                  </p>
                </div>
              </div>

              <div className="py-5 space-y-3 border-b border-dashed border-[#3F3F46] text-sm">
                <div className="flex justify-between gap-4">
                  <span className="text-[#71717A]">Barbero</span>
                  <span className="font-semibold text-[#F4F3EF] text-right">{ticket.barberName}</span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-[#71717A]">Servicio</span>
                  <span className="font-semibold text-[#F4F3EF] text-right">
                    {ticket.serviceName}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-[#71717A]">Duración</span>
                  <span className="font-mono tabular-nums text-[#D4D4D8]">
                    {ticket.durationMin} min ({formatDisplayTime(ticket.startTime)}–{formatDisplayTime(ticket.endTime)})
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-[#71717A]">Cliente</span>
                  <span className="font-medium text-[#F4F3EF]">{ticket.clientName}</span>
                </div>
                <div className="flex justify-between gap-4 pt-1">
                  <span className="text-[#71717A]">Total estimado</span>
                  <span className="font-mono font-semibold tabular-nums text-[#E5B45B] text-base">
                    {formatUsd(ticket.priceUsd)}
                  </span>
                </div>
              </div>

              {ticket.shopAddress && (
                <p className="pt-4 text-xs text-[#A1A1AA] flex items-start gap-2">
                  <MapPin className="w-3.5 h-3.5 text-[#D4A044] shrink-0 mt-0.5" />
                  <span>{ticket.shopAddress}</span>
                </p>
              )}

              <div className="mt-4 flex items-center justify-center gap-2 text-[11px] font-mono text-[#71717A]">
                <span>Ref: {ticket.id.slice(0, 8).toUpperCase()} · Llega 5 min antes</span>
                <button
                  type="button"
                  onClick={async () => {
                    const code = ticket.id.slice(0, 8).toUpperCase();
                    try {
                      await navigator.clipboard.writeText(code);
                    } catch {
                      // ignore clipboard restriction
                    }
                    setRefCopied(true);
                    setTimeout(() => setRefCopied(false), 1800);
                  }}
                  aria-label="Copiar código de referencia"
                  className="p-1 rounded hover:bg-[#1C1C22] text-[#E5B45B] cursor-pointer"
                >
                  {refCopied ? <Check className="w-3.5 h-3.5 text-[#4ADE80]" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>
          </div>

          <div className="mt-6 space-y-2.5">
            <a
              href={waShopLink}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full inline-flex items-center justify-center gap-2 min-h-[50px] px-5 bg-[#22C55E] text-[#0B0B0D] font-bold text-sm rounded-xl hover:bg-[#34D399] transition-colors"
            >
              <MessageCircle className="w-4 h-4" />
              Enviar comprobante a la barbería
            </a>
            <button
              type="button"
              onClick={() =>
                downloadIcsEvent({
                  title: `${ticket.serviceName} en ${ticket.shopName}`,
                  description: `Barbero: ${ticket.barberName}\nCliente: ${ticket.clientName}\nTotal estimado: ${formatUsd(ticket.priceUsd)}`,
                  location: ticket.shopAddress,
                  date: ticket.date,
                  startTime: ticket.startTime,
                  endTime: ticket.endTime,
                  uid: ticket.id,
                })
              }
              className="w-full inline-flex items-center justify-center gap-2 min-h-[48px] px-5 bg-[#1C1C22] border border-[#26262E] text-[#E5B45B] font-semibold text-sm rounded-xl hover:border-[#D4A044]/60 transition-colors cursor-pointer"
            >
              <CalendarPlus className="w-4 h-4" />
              Agregar a mi calendario (.ics)
            </button>
            <button
              type="button"
              onClick={resetBooking}
              className="w-full min-h-[46px] px-5 bg-[#141418] border border-[#26262E] text-[#A1A1AA] hover:text-[#F4F3EF] font-medium text-sm rounded-xl hover:border-[#3F3F4A] transition-colors cursor-pointer"
            >
              Hacer otra reserva
            </button>
          </div>
        </div>
      </main>
    );
  }

  const canProceedStep1 = Boolean(selectedBarber && selectedService);

  return (
    <div className="min-h-[100dvh] bg-[#0B0B0D] text-[#F4F3EF] pb-24">
      {/* Compact Branded Shop Header */}
      <header className="sticky top-0 z-30 bg-[#0B0B0D]/92 backdrop-blur-md border-b border-[#26262E]">
        <div className="max-w-2xl mx-auto px-4 h-16 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#F4F3EF] truncate leading-none">
              {shop.name}
            </h1>
            {shop.address && (
              <p className="text-[11px] text-[#A1A1AA] truncate mt-0.5">{shop.address}</p>
            )}
          </div>
          <span className="font-mono text-xs text-[#E5B45B] tabular-nums whitespace-nowrap shrink-0">
            Paso {step} / 3
          </span>
        </div>
        {/* Progress bar */}
        <div className="h-[2px] bg-[#1C1C22] w-full">
          <div
            className="h-full bg-[#D4A044] transition-all duration-300"
            style={{ width: `${(step / 3) * 100}%` }}
          />
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 pt-6">
        {/* PASO 1: Barbero y Servicio */}
        {step === 1 && (
          <div className="space-y-8">
            <section>
              <div className="flex items-center justify-between mb-3.5">
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#F4F3EF]">
                  1. Elige tu barbero
                </h2>
                <span className="text-xs text-[#71717A]">
                  {barbers.length} disponible{barbers.length === 1 ? '' : 's'}
                </span>
              </div>

              {barbers.length === 0 ? (
                <p className="text-sm text-[#A1A1AA] p-4 rounded-xl bg-[#141418] border border-[#26262E]">
                  Esta barbería aún no tiene barberos cargados.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {barbers.map((barber) => {
                    const active = selectedBarberId === barber.id;
                    return (
                      <button
                        key={barber.id}
                        type="button"
                        onClick={() => setSelectedBarberId(barber.id)}
                        className={`text-left min-h-[76px] p-4 rounded-2xl border transition-all flex items-center gap-3.5 cursor-pointer active:scale-[0.99] ${
                          active
                            ? 'bg-[#D4A044]/12 border-[#D4A044]'
                            : 'bg-[#141418] border-[#26262E] hover:border-[#3F3F4A]'
                        }`}
                      >
                        <div
                          className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 font-display text-xl font-bold ${
                            active
                              ? 'bg-[#D4A044] text-[#0B0B0D]'
                              : 'bg-[#1C1C22] text-[#E5B45B]'
                          }`}
                        >
                          {barber.name.trim().charAt(0).toUpperCase() || <User className="w-5 h-5" />}
                        </div>
                        <div className="min-w-0">
                          <p className="font-semibold text-base text-[#F4F3EF] truncate">
                            {barber.name}
                          </p>
                          {barber.specialty && (
                            <p className="text-xs text-[#A1A1AA] truncate mt-0.5">
                              {barber.specialty}
                            </p>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            <section>
              <div className="flex items-center justify-between mb-3.5">
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#F4F3EF]">
                  2. Elige el servicio
                </h2>
              </div>

              {services.length === 0 ? (
                <p className="text-sm text-[#A1A1AA] p-4 rounded-xl bg-[#141418] border border-[#26262E]">
                  Esta barbería aún no tiene servicios cargados.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {services.map((service) => {
                    const active = selectedServiceId === service.id;
                    return (
                      <button
                        key={service.id}
                        type="button"
                        onClick={() => setSelectedServiceId(service.id)}
                        className={`w-full text-left min-h-[68px] p-4 rounded-2xl border transition-all flex items-center justify-between gap-4 cursor-pointer active:scale-[0.99] ${
                          active
                            ? 'bg-[#D4A044]/12 border-[#D4A044]'
                            : 'bg-[#141418] border-[#26262E] hover:border-[#3F3F4A]'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-base text-[#F4F3EF] truncate">
                            {service.name}
                          </p>
                          <p className="text-xs text-[#A1A1AA] mt-0.5 font-mono tabular-nums">
                            {service.duration_min} min
                          </p>
                        </div>
                        <span
                          className={`font-display text-2xl font-bold tabular-nums shrink-0 ${
                            active ? 'text-[#E5B45B]' : 'text-[#F4F3EF]'
                          }`}
                        >
                          {formatUsd(service.price_usd)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}

        {/* PASO 2: Fecha y Hora */}
        {step === 2 && (
          <div className="space-y-7">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#A1A1AA] hover:text-[#F4F3EF] min-h-[40px] cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              Cambiar barbero o servicio
            </button>

            {/* Quick selection recap */}
            <div className="pb-4 border-b border-[#26262E] flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#A1A1AA]">
              <span className="text-[#F4F3EF] font-semibold">{selectedBarber?.name}</span>
              <span aria-hidden="true">·</span>
              <span>{selectedService?.name}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{selectedService?.duration_min} min</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-[#E5B45B]">
                {formatUsd(selectedService?.price_usd || 0)}
              </span>
            </div>

            <section>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#F4F3EF] mb-3.5">
                Elige el día
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                <button
                  type="button"
                  onClick={() => setSelectedDate(todayStr)}
                  className={`min-h-[48px] px-4 rounded-xl border text-sm font-semibold transition-colors cursor-pointer ${
                    selectedDate === todayStr
                      ? 'bg-[#D4A044] border-[#D4A044] text-[#0B0B0D]'
                      : 'bg-[#141418] border-[#26262E] text-[#F4F3EF] hover:border-[#3F3F4A]'
                  }`}
                >
                  Hoy
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedDate(tomorrowStr)}
                  className={`min-h-[48px] px-4 rounded-xl border text-sm font-semibold transition-colors cursor-pointer ${
                    selectedDate === tomorrowStr
                      ? 'bg-[#D4A044] border-[#D4A044] text-[#0B0B0D]'
                      : 'bg-[#141418] border-[#26262E] text-[#F4F3EF] hover:border-[#3F3F4A]'
                  }`}
                >
                  Mañana
                </button>
                <div className="col-span-2 sm:col-span-1 relative">
                  <CalendarDays className="w-4 h-4 text-[#A1A1AA] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="date"
                    min={todayStr}
                    value={selectedDate}
                    onChange={(e) => {
                      if (e.target.value) setSelectedDate(e.target.value);
                    }}
                    aria-label="Seleccionar fecha"
                    className="w-full min-h-[48px] pl-9 pr-3 rounded-xl bg-[#141418] border border-[#26262E] text-sm font-mono text-[#F4F3EF] focus:outline-none focus:border-[#D4A044]"
                  />
                </div>
              </div>
            </section>

            <section>
              <div className="flex items-center justify-between mb-3.5">
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#F4F3EF]">
                  Horas disponibles
                </h2>
                <span className="text-xs text-[#A1A1AA] capitalize">
                  {formatReadableDate(selectedDate)}
                </span>
              </div>

              {loadingSlots ? (
                <div className="py-12 flex flex-col items-center justify-center text-[#A1A1AA]">
                  <Loader2 className="w-6 h-6 animate-spin text-[#D4A044] mb-2" />
                  <p className="text-xs">Calculando disponibilidad...</p>
                </div>
              ) : availableSlots.length === 0 ? (
                <div className="p-6 rounded-2xl bg-[#141418] border border-[#26262E] text-center">
                  <Clock className="w-7 h-7 text-[#71717A] mx-auto mb-2.5" />
                  <p className="font-semibold text-[#F4F3EF]">
                    No quedan horas disponibles para este día
                  </p>
                  <p className="text-xs text-[#A1A1AA] mt-1">
                    Prueba seleccionando mañana u otra fecha disponible.
                  </p>
                  {selectedDate === todayStr && (
                    <button
                      type="button"
                      onClick={() => setSelectedDate(tomorrowStr)}
                      className="mt-4 min-h-[44px] px-5 rounded-xl bg-[#D4A044] text-[#0B0B0D] text-xs font-bold cursor-pointer"
                    >
                      Ver horas de mañana
                    </button>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                  {availableSlots.map((slot) => {
                    const active = selectedSlot?.start_time === slot.start_time;
                    return (
                      <button
                        key={slot.start_time}
                        type="button"
                        onClick={() => setSelectedSlot(slot)}
                        className={`min-h-[50px] px-2 rounded-xl border font-mono text-sm font-medium tabular-nums transition-all cursor-pointer active:scale-[0.97] ${
                          active
                            ? 'bg-[#D4A044] border-[#D4A044] text-[#0B0B0D] font-bold'
                            : 'bg-[#141418] border-[#26262E] text-[#F4F3EF] hover:border-[#D4A044]/60'
                        }`}
                      >
                        {slot.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}

        {/* PASO 3: Solo Nombre y WhatsApp */}
        {step === 3 && (
          <form onSubmit={handleConfirmBooking} className="space-y-6">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#A1A1AA] hover:text-[#F4F3EF] min-h-[40px] cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              Cambiar fecha u hora
            </button>

            <div className="bg-[#141418] border border-[#26262E] rounded-2xl p-5 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-xs text-[#E5B45B] font-medium capitalize">
                  {formatReadableDate(selectedDate)}
                </p>
                <p className="font-semibold text-base text-[#F4F3EF] mt-0.5 truncate">
                  {selectedService?.name} · {selectedBarber?.name}
                </p>
                <p className="text-xs text-[#A1A1AA] font-mono tabular-nums mt-0.5">
                  {selectedService?.duration_min} min · {formatUsd(selectedService?.price_usd || 0)}
                </p>
              </div>
              <div className="text-right shrink-0">
                <p className="font-display text-3xl font-bold text-[#E5B45B] tabular-nums leading-none">
                  {selectedSlot?.label}
                </p>
              </div>
            </div>

            <div className="space-y-4">
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#F4F3EF]">
                Tus datos para reservar
              </h2>

              <div>
                <label
                  htmlFor="client-name"
                  className="block text-xs font-medium text-[#A1A1AA] mb-1.5"
                >
                  Tu Nombre *
                </label>
                <input
                  id="client-name"
                  type="text"
                  required
                  autoComplete="name"
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  placeholder="Ej. Andrés Pérez"
                  className="w-full min-h-[52px] px-4 rounded-xl bg-[#141418] border border-[#26262E] text-base text-[#F4F3EF] placeholder:text-[#52525B] focus:outline-none focus:border-[#D4A044]"
                />
              </div>

              <div>
                <label
                  htmlFor="client-phone"
                  className="block text-xs font-medium text-[#A1A1AA] mb-1.5"
                >
                  Tu WhatsApp (ej. 04141234567) *
                </label>
                <input
                  id="client-phone"
                  type="tel"
                  required
                  inputMode="tel"
                  autoComplete="tel"
                  value={clientPhone}
                  onChange={(e) => setClientPhone(e.target.value)}
                  placeholder="04141234567"
                  className="w-full min-h-[52px] px-4 rounded-xl bg-[#141418] border border-[#26262E] text-base font-mono text-[#F4F3EF] placeholder:text-[#52525B] focus:outline-none focus:border-[#D4A044]"
                />
              </div>
            </div>

            {submitError && (
              <div className="px-4 py-3 rounded-xl bg-[#EF4444]/10 border border-[#EF4444]/35 text-sm text-[#FCA5A5]">
                {submitError}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[54px] inline-flex items-center justify-center gap-2 bg-[#D4A044] text-[#0B0B0D] font-bold text-base rounded-xl hover:bg-[#E5B45B] active:scale-[0.98] disabled:opacity-60 transition-all cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  Confirmando turno...
                </>
              ) : (
                'Confirmar mi turno'
              )}
            </button>
          </form>
        )}
      </main>

      {/* Sticky Thumb-Zone Bottom CTA for Steps 1 & 2 */}
      {step === 1 && (
        <div className="fixed bottom-0 left-0 right-0 z-30 p-3.5 bg-gradient-to-t from-[#0B0B0D] via-[#0B0B0D] to-transparent">
          <div className="max-w-2xl mx-auto">
            <button
              type="button"
              disabled={!canProceedStep1}
              onClick={() => {
                setStep(2);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="w-full min-h-[52px] bg-[#D4A044] text-[#0B0B0D] font-bold text-sm rounded-xl hover:bg-[#E5B45B] disabled:opacity-40 disabled:cursor-not-allowed active:scale-[0.98] transition-all cursor-pointer"
            >
              Elegir fecha y hora
            </button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="fixed bottom-0 left-0 right-0 z-30 p-3.5 bg-gradient-to-t from-[#0B0B0D] via-[#0B0B0D] to-transparent">
          <div className="max-w-2xl mx-auto">
            <button
              type="button"
              disabled={!selectedSlot}
              onClick={() => {
                setStep(3);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="w-full min-h-[52px] bg-[#D4A044] text-[#0B0B0D] font-bold text-sm rounded-xl hover:bg-[#E5B45B] disabled:opacity-40 disabled:cursor-not-allowed active:scale-[0.98] transition-all cursor-pointer"
            >
              {selectedSlot ? `Continuar con ${selectedSlot.label}` : 'Selecciona una hora'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
