import React, { useState } from 'react';
import {
  CheckCircle2,
  Loader2,
  MessageCircle,
  Plus,
  Sparkles,
  Trash2,
  ArrowLeft,
  Clock,
  Scissors,
  UserPlus,
} from 'lucide-react';
import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabase';
import {
  ADMIN_WHATSAPP,
  buildWhatsAppLink,
  getPublicBookingUrl,
  slugifyBarbershop,
} from '../lib/venezuela';
import { navigateTo } from '../lib/router';
import { SupabaseNotice } from '../components/SupabaseNotice';
import { ParsedOnboardingConfig } from '../types/database';

interface DraftBarber {
  id: string;
  name: string;
  specialty: string;
}

interface DraftService {
  id: string;
  name: string;
  duration_min: string;
  price_usd: string;
}

function uid() {
  return Math.random().toString(36).slice(2, 10);
}

const EXAMPLE_PROMPT =
  'Somos 3 barberos: Carlos (fade y diseño), Luis (barba y clásico) y Diego. Abrimos de 9am a 8pm, almorzamos de 1pm a 2pm y trabajamos con bloques de 30 minutos. Servicios: Corte clásico 30 min $8, Fade o degradado 40 min $10, Arreglo de barba 20 min $5, Combo corte y barba 60 min $13.';

export function RegisterPage() {
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [ownerName, setOwnerName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [accessPin, setAccessPin] = useState('');

  const [openTime, setOpenTime] = useState('09:00');
  const [closeTime, setCloseTime] = useState('20:00');
  const [breakStart, setBreakStart] = useState('13:00');
  const [breakEnd, setBreakEnd] = useState('14:00');
  const [slotIntervalMin, setSlotIntervalMin] = useState('30');

  const [barbers, setBarbers] = useState<DraftBarber[]>([
    { id: uid(), name: '', specialty: '' },
  ]);
  const [services, setServices] = useState<DraftService[]>([
    { id: uid(), name: 'Corte clásico', duration_min: '30', price_usd: '8' },
  ]);

  // AI Assistant state
  const [aiOpen, setAiOpen] = useState(false);
  const [aiText, setAiText] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');
  const [aiSuccess, setAiSuccess] = useState('');

  // Submit state
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [createdShop, setCreatedShop] = useState<{
    name: string;
    slug: string;
    owner_name: string;
    phone: string;
  } | null>(null);

  const handleNameChange = (value: string) => {
    setName(value);
    if (!slugTouched) {
      setSlug(slugifyBarbershop(value));
    }
  };

  const handleSlugChange = (value: string) => {
    setSlugTouched(true);
    setSlug(slugifyBarbershop(value));
  };

  const addBarber = () => {
    setBarbers((prev) => [...prev, { id: uid(), name: '', specialty: '' }]);
  };

  const removeBarber = (id: string) => {
    setBarbers((prev) => (prev.length > 1 ? prev.filter((b) => b.id !== id) : prev));
  };

  const updateBarber = (id: string, field: 'name' | 'specialty', value: string) => {
    setBarbers((prev) => prev.map((b) => (b.id === id ? { ...b, [field]: value } : b)));
  };

  const addService = () => {
    setServices((prev) => [...prev, { id: uid(), name: '', duration_min: '30', price_usd: '10' }]);
  };

  const removeService = (id: string) => {
    setServices((prev) => (prev.length > 1 ? prev.filter((s) => s.id !== id) : prev));
  };

  const updateService = (
    id: string,
    field: 'name' | 'duration_min' | 'price_usd',
    value: string
  ) => {
    setServices((prev) => prev.map((s) => (s.id === id ? { ...s, [field]: value } : s)));
  };

  const handleParseWithAI = async () => {
    setAiError('');
    setAiSuccess('');
    if (aiText.trim().length < 8) {
      setAiError('Describe brevemente cuántos barberos son, sus horarios y servicios con precios.');
      return;
    }

    setAiLoading(true);
    try {
      const response = await fetch('/api/parse-onboarding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ description: aiText.trim() }),
      });

      const payload = await response.json();
      if (!response.ok || !payload?.data) {
        throw new Error(payload?.error || 'No se pudo procesar la descripción con IA.');
      }

      const cfg: ParsedOnboardingConfig = payload.data;
      if (cfg.open_time) setOpenTime(cfg.open_time);
      if (cfg.close_time) setCloseTime(cfg.close_time);
      setBreakStart(cfg.break_start || '');
      setBreakEnd(cfg.break_end || '');
      if (cfg.slot_interval_min) setSlotIntervalMin(String(cfg.slot_interval_min));

      if (cfg.barbers && cfg.barbers.length > 0) {
        setBarbers(
          cfg.barbers.map((b) => ({
            id: uid(),
            name: b.name || '',
            specialty: b.specialty || '',
          }))
        );
      }

      if (cfg.services && cfg.services.length > 0) {
        setServices(
          cfg.services.map((s) => ({
            id: uid(),
            name: s.name || '',
            duration_min: String(s.duration_min || 30),
            price_usd: String(s.price_usd ?? 0),
          }))
        );
      }

      setAiSuccess(
        `Listo: se cargaron horarios (${cfg.open_time}–${cfg.close_time}), ${cfg.barbers.length} barbero(s) y ${cfg.services.length} servicio(s). Revisa y ajusta si lo necesitas.`
      );
      setAiOpen(false);
    } catch (err: unknown) {
      setAiError(err instanceof Error ? err.message : 'Error conectando con el asistente IA.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');

    if (!isSupabaseConfigured) {
      setSubmitError(
        'Falta configurar VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY para registrar tu barbería.'
      );
      return;
    }

    const cleanSlug = slugifyBarbershop(slug || name);
    if (!name.trim()) {
      setSubmitError('Ingresa el nombre de la barbería.');
      return;
    }
    if (!cleanSlug) {
      setSubmitError('El enlace personalizado (slug) no es válido.');
      return;
    }
    if (!ownerName.trim() || !phone.trim() || !accessPin.trim()) {
      setSubmitError('Completa el nombre del dueño, WhatsApp y PIN de acceso al panel.');
      return;
    }
    if (accessPin.trim().length < 4) {
      setSubmitError('El PIN de acceso debe tener al menos 4 caracteres.');
      return;
    }

    const validBarbers = barbers.filter((b) => b.name.trim().length > 0);
    const validServices = services.filter(
      (s) => s.name.trim().length > 0 && Number(s.duration_min) > 0
    );

    if (validBarbers.length === 0) {
      setSubmitError('Agrega al menos un barbero.');
      return;
    }
    if (validServices.length === 0) {
      setSubmitError('Agrega al menos un servicio con duración válida.');
      return;
    }

    setSubmitting(true);
    try {
      const supabase = getSupabaseClient();

      // Check slug availability first
      const { data: existing, error: lookupError } = await supabase
        .from('barbershops')
        .select('id')
        .eq('slug', cleanSlug)
        .maybeSingle();

      if (lookupError) throw lookupError;
      if (existing) {
        setSubmitError(
          `El enlace "/b/${cleanSlug}" ya está en uso por otra barbería. Prueba con otro.`
        );
        setSubmitting(false);
        return;
      }

      const { data: shopData, error: shopError } = await supabase
        .from('barbershops')
        .insert({
          name: name.trim(),
          slug: cleanSlug,
          owner_name: ownerName.trim(),
          phone: phone.trim(),
          address: address.trim() || null,
          access_pin: accessPin.trim(),
          open_time: openTime,
          close_time: closeTime,
          break_start: breakStart || null,
          break_end: breakEnd || null,
          slot_interval_min: Number(slotIntervalMin) || 30,
          is_active: false,
          subscription_ends_at: null,
        })
        .select('id, name, slug, owner_name, phone')
        .single();

      if (shopError) throw shopError;

      const barberPayload = validBarbers.map((b) => ({
        barbershop_id: shopData.id,
        name: b.name.trim(),
        specialty: b.specialty.trim() || null,
        is_active: true,
      }));

      const { error: barbersError } = await supabase.from('barbers').insert(barberPayload);
      if (barbersError) {
        // Fallback if table does not include optional specialty/is_active columns
        const { error: minimalBarbersError } = await supabase.from('barbers').insert(
          validBarbers.map((b) => ({
            barbershop_id: shopData.id,
            name: b.name.trim(),
          }))
        );
        if (minimalBarbersError) throw minimalBarbersError;
      }

      const servicePayload = validServices.map((s) => ({
        barbershop_id: shopData.id,
        name: s.name.trim(),
        duration_min: Math.max(10, Math.round(Number(s.duration_min) || 30)),
        price_usd: Math.max(0, Number(s.price_usd) || 0),
        is_active: true,
      }));

      const { error: servicesError } = await supabase.from('services').insert(servicePayload);
      if (servicesError) {
        const { error: minimalServicesError } = await supabase.from('services').insert(
          validServices.map((s) => ({
            barbershop_id: shopData.id,
            name: s.name.trim(),
            duration_min: Math.max(10, Math.round(Number(s.duration_min) || 30)),
            price_usd: Math.max(0, Number(s.price_usd) || 0),
          }))
        );
        if (minimalServicesError) throw minimalServicesError;
      }

      setCreatedShop(shopData);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err: unknown) {
      const message =
        err && typeof err === 'object' && 'message' in err
          ? String((err as { message: unknown }).message)
          : 'Ocurrió un error al guardar el registro.';
      setSubmitError(message);
    } finally {
      setSubmitting(false);
    }
  };

  if (createdShop) {
    const paymentMessage = `¡Hola! Acabo de registrar mi barbería "${createdShop.name}" (enlace: /b/${createdShop.slug}) a nombre de ${createdShop.owner_name}. Mi WhatsApp es ${createdShop.phone}. Quiero reportar el pago de mi suscripción mensual para activar la agenda.`;
    const waLink = buildWhatsAppLink(ADMIN_WHATSAPP, paymentMessage);

    return (
      <main className="max-w-2xl mx-auto px-4 sm:px-6 py-12 sm:py-20">
        <div className="bg-[#141418] border border-[#26262E] rounded-2xl p-6 sm:p-10 text-center">
          <div className="w-14 h-14 mx-auto rounded-full bg-[#D4A044]/15 border border-[#D4A044]/40 flex items-center justify-center mb-5">
            <CheckCircle2 className="w-7 h-7 text-[#E5B45B]" />
          </div>
          <p className="text-xs font-medium text-[#E5B45B] mb-2">Registro enviado</p>
          <h1 className="font-display text-4xl sm:text-5xl font-bold text-[#F4F3EF]">
            Pendiente de activación
          </h1>
          <p className="mt-4 text-sm sm:text-base text-[#A1A1AA] leading-relaxed max-w-lg mx-auto">
            Tu barbería <strong className="text-[#F4F3EF]">{createdShop.name}</strong> fue registrada correctamente y está pendiente de activación por suscripción mensual. Envía el comprobante al administrador para habilitar tu agenda.
          </p>

          <div className="mt-7 p-4 rounded-xl bg-[#0B0B0D] border border-[#26262E] text-left space-y-2 text-sm">
            <div className="flex justify-between gap-4">
              <span className="text-[#71717A]">Tu enlace público</span>
              <span className="font-mono text-[#E5B45B] truncate">
                /b/{createdShop.slug}
              </span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-[#71717A]">Estado actual</span>
              <span className="text-[#E5B45B] font-medium">Pendiente de pago</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-[#71717A]">URL completa</span>
              <span className="font-mono text-xs text-[#A1A1AA] truncate">
                {getPublicBookingUrl(createdShop.slug)}
              </span>
            </div>
          </div>

          <div className="mt-8 flex flex-col sm:flex-row gap-3">
            <a
              href={waLink}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 inline-flex items-center justify-center gap-2 min-h-[52px] px-5 bg-[#22C55E] text-[#0B0B0D] font-semibold text-sm rounded-xl hover:bg-[#34D399] transition-colors"
            >
              <MessageCircle className="w-5 h-5" />
              Reportar pago por WhatsApp
            </a>
            <button
              type="button"
              onClick={() => navigateTo('/')}
              className="inline-flex items-center justify-center min-h-[52px] px-5 bg-[#1C1C22] border border-[#26262E] text-[#F4F3EF] font-medium text-sm rounded-xl hover:border-[#3F3F4A] transition-colors cursor-pointer"
            >
              Volver al inicio
            </button>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 pb-20">
      <button
        type="button"
        onClick={() => navigateTo('/')}
        className="inline-flex items-center gap-2 text-xs font-medium text-[#A1A1AA] hover:text-[#F4F3EF] mb-6 min-h-[40px] cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        Volver al inicio
      </button>

      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
        <div>
          <p className="text-xs font-medium text-[#E5B45B] mb-2">Alta de barbería</p>
          <h1 className="font-display text-4xl sm:text-5xl font-bold text-[#F4F3EF] leading-none">
            Registra tu barbería
          </h1>
          <p className="mt-3 text-sm sm:text-base text-[#A1A1AA] max-w-xl">
            Configura tus horarios, equipo y precios. Una vez enviado, nuestro equipo activa tu enlace al confirmar la suscripción mensual.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setAiOpen((prev) => !prev);
            setAiError('');
          }}
          className="inline-flex items-center justify-center gap-2 min-h-[48px] px-5 rounded-xl bg-[#D4A044]/15 border border-[#D4A044]/45 text-[#E5B45B] text-sm font-semibold hover:bg-[#D4A044]/25 active:scale-[0.98] transition-all whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Sparkles className="w-4 h-4" />
          Configurar tiempos y servicios con IA
        </button>
      </div>

      <div className="mb-6">
        <SupabaseNotice />
      </div>

      {/* AI Onboarding Panel */}
      {aiOpen && (
        <section className="mb-8 bg-[#141418] border border-[#D4A044]/45 rounded-2xl p-5 sm:p-6">
          <div className="flex items-start justify-between gap-4 mb-3">
            <div>
              <h2 className="font-display text-2xl font-bold text-[#F4F3EF]">
                Asistente de configuración rápida
              </h2>
              <p className="text-xs sm:text-sm text-[#A1A1AA] mt-1">
                Escribe en un párrafo cuántos barberos trabajan, tu horario, hora de almuerzo y tus servicios con precio en USD.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setAiText(EXAMPLE_PROMPT)}
              className="text-xs font-medium text-[#E5B45B] hover:underline whitespace-nowrap shrink-0 min-h-[36px] cursor-pointer"
            >
              Usar ejemplo
            </button>
          </div>

          <textarea
            value={aiText}
            onChange={(e) => setAiText(e.target.value)}
            rows={4}
            placeholder={EXAMPLE_PROMPT}
            className="w-full rounded-xl bg-[#0B0B0D] border border-[#26262E] p-3.5 text-sm text-[#F4F3EF] placeholder:text-[#52525B] focus:outline-none focus:border-[#D4A044] resize-y"
          />

          {aiError && (
            <p className="mt-3 text-xs sm:text-sm text-[#F87171]">{aiError}</p>
          )}

          <div className="mt-4 flex flex-col sm:flex-row gap-3 justify-end">
            <button
              type="button"
              onClick={() => setAiOpen(false)}
              className="min-h-[44px] px-4 rounded-xl text-sm font-medium text-[#A1A1AA] hover:text-[#F4F3EF] hover:bg-[#1C1C22] transition-colors cursor-pointer"
            >
              Cerrar
            </button>
            <button
              type="button"
              disabled={aiLoading}
              onClick={handleParseWithAI}
              className="inline-flex items-center justify-center gap-2 min-h-[46px] px-5 rounded-xl bg-[#D4A044] text-[#0B0B0D] text-sm font-semibold hover:bg-[#E5B45B] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {aiLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Analizando con Gemini...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  Rellenar formulario automáticamente
                </>
              )}
            </button>
          </div>
        </section>
      )}

      {aiSuccess && (
        <div className="mb-6 px-4 py-3 rounded-xl bg-[#22C55E]/10 border border-[#22C55E]/35 text-sm text-[#86EFAC] flex items-center gap-2.5">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{aiSuccess}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-8">
        {/* Datos principales */}
        <section className="bg-[#141418] border border-[#26262E] rounded-2xl p-5 sm:p-7">
          <h2 className="font-display text-2xl font-bold text-[#F4F3EF] mb-5">
            01. Datos de la barbería
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="shop-name" className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                Nombre de la barbería *
              </label>
              <input
                id="shop-name"
                type="text"
                required
                value={name}
                onChange={(e) => handleNameChange(e.target.value)}
                placeholder="Ej. Elite Barber Caracas"
                className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#0B0B0D] border border-[#26262E] text-sm text-[#F4F3EF] placeholder:text-[#52525B] focus:outline-none focus:border-[#D4A044]"
              />
            </div>

            <div>
              <label htmlFor="shop-slug" className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                Slug personalizado (enlace público) *
              </label>
              <div className="flex items-center min-h-[46px] px-3.5 rounded-xl bg-[#0B0B0D] border border-[#26262E] focus-within:border-[#D4A044]">
                <span className="font-mono text-xs text-[#71717A] mr-1">/b/</span>
                <input
                  id="shop-slug"
                  type="text"
                  required
                  value={slug}
                  onChange={(e) => handleSlugChange(e.target.value)}
                  placeholder="elite-barber"
                  className="w-full bg-transparent text-sm font-mono text-[#E5B45B] placeholder:text-[#52525B] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="owner-name" className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                Nombre del dueño *
              </label>
              <input
                id="owner-name"
                type="text"
                required
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                placeholder="Ej. Carlos Mendoza"
                className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#0B0B0D] border border-[#26262E] text-sm text-[#F4F3EF] placeholder:text-[#52525B] focus:outline-none focus:border-[#D4A044]"
              />
            </div>

            <div>
              <label htmlFor="owner-phone" className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                WhatsApp del dueño *
              </label>
              <input
                id="owner-phone"
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="04141234567"
                className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#0B0B0D] border border-[#26262E] text-sm font-mono text-[#F4F3EF] placeholder:text-[#52525B] focus:outline-none focus:border-[#D4A044]"
              />
            </div>

            <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <label htmlFor="shop-address" className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                  Dirección (opcional)
                </label>
                <input
                  id="shop-address"
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Ej. Av. Principal de Las Mercedes, Local 4, Caracas"
                  className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#0B0B0D] border border-[#26262E] text-sm text-[#F4F3EF] placeholder:text-[#52525B] focus:outline-none focus:border-[#D4A044]"
                />
              </div>

              <div>
                <label htmlFor="shop-pin" className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                  PIN del panel barbero *
                </label>
                <input
                  id="shop-pin"
                  type="text"
                  inputMode="numeric"
                  required
                  minLength={4}
                  maxLength={10}
                  value={accessPin}
                  onChange={(e) => setAccessPin(e.target.value.replace(/\s/g, ''))}
                  placeholder="Ej. 4820"
                  className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#0B0B0D] border border-[#26262E] text-sm font-mono tracking-widest text-[#F4F3EF] placeholder:text-[#52525B] placeholder:tracking-normal focus:outline-none focus:border-[#D4A044]"
                />
              </div>
            </div>
          </div>
        </section>

        {/* Horarios */}
        <section className="bg-[#141418] border border-[#26262E] rounded-2xl p-5 sm:p-7">
          <div className="flex items-center gap-2.5 mb-5">
            <Clock className="w-5 h-5 text-[#D4A044]" />
            <h2 className="font-display text-2xl font-bold text-[#F4F3EF]">
              02. Horarios y bloques
            </h2>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
            <div>
              <label htmlFor="open-time" className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                Apertura
              </label>
              <input
                id="open-time"
                type="time"
                value={openTime}
                onChange={(e) => setOpenTime(e.target.value)}
                className="w-full min-h-[46px] px-3 rounded-xl bg-[#0B0B0D] border border-[#26262E] text-sm font-mono text-[#F4F3EF] focus:outline-none focus:border-[#D4A044]"
              />
            </div>

            <div>
              <label htmlFor="close-time" className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                Cierre
              </label>
              <input
                id="close-time"
                type="time"
                value={closeTime}
                onChange={(e) => setCloseTime(e.target.value)}
                className="w-full min-h-[46px] px-3 rounded-xl bg-[#0B0B0D] border border-[#26262E] text-sm font-mono text-[#F4F3EF] focus:outline-none focus:border-[#D4A044]"
              />
            </div>

            <div>
              <label htmlFor="break-start" className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                Inicio almuerzo
              </label>
              <input
                id="break-start"
                type="time"
                value={breakStart}
                onChange={(e) => setBreakStart(e.target.value)}
                className="w-full min-h-[46px] px-3 rounded-xl bg-[#0B0B0D] border border-[#26262E] text-sm font-mono text-[#F4F3EF] focus:outline-none focus:border-[#D4A044]"
              />
            </div>

            <div>
              <label htmlFor="break-end" className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                Fin almuerzo
              </label>
              <input
                id="break-end"
                type="time"
                value={breakEnd}
                onChange={(e) => setBreakEnd(e.target.value)}
                className="w-full min-h-[46px] px-3 rounded-xl bg-[#0B0B0D] border border-[#26262E] text-sm font-mono text-[#F4F3EF] focus:outline-none focus:border-[#D4A044]"
              />
            </div>

            <div className="col-span-2 sm:col-span-1">
              <label htmlFor="slot-interval" className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                Intervalo
              </label>
              <select
                id="slot-interval"
                value={slotIntervalMin}
                onChange={(e) => setSlotIntervalMin(e.target.value)}
                className="w-full min-h-[46px] px-3 rounded-xl bg-[#0B0B0D] border border-[#26262E] text-sm font-mono text-[#F4F3EF] focus:outline-none focus:border-[#D4A044]"
              >
                <option value="15">15 min</option>
                <option value="20">20 min</option>
                <option value="30">30 min</option>
                <option value="45">45 min</option>
                <option value="60">60 min</option>
              </select>
            </div>
          </div>
          <p className="mt-3 text-xs text-[#71717A]">
            Si trabajas horario corrido sin descanso, deja las horas de almuerzo vacías.
          </p>
        </section>

        {/* Barberos */}
        <section className="bg-[#141418] border border-[#26262E] rounded-2xl p-5 sm:p-7">
          <div className="flex items-center justify-between gap-4 mb-5">
            <div className="flex items-center gap-2.5">
              <UserPlus className="w-5 h-5 text-[#D4A044]" />
              <h2 className="font-display text-2xl font-bold text-[#F4F3EF]">
                03. Barberos ({barbers.length})
              </h2>
            </div>
            <button
              type="button"
              onClick={addBarber}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-lg bg-[#1C1C22] border border-[#26262E] text-xs font-semibold text-[#E5B45B] hover:border-[#D4A044]/60 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Agregar barbero
            </button>
          </div>

          <div className="space-y-3">
            {barbers.map((barber, index) => (
              <div
                key={barber.id}
                className="grid grid-cols-1 sm:grid-cols-12 gap-3 pb-3 border-b border-[#26262E]/70 last:border-b-0 last:pb-0 items-center"
              >
                <div className="sm:col-span-5">
                  <input
                    type="text"
                    required
                    value={barber.name}
                    onChange={(e) => updateBarber(barber.id, 'name', e.target.value)}
                    placeholder={`Nombre del barbero ${index + 1}`}
                    aria-label={`Nombre del barbero ${index + 1}`}
                    className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#0B0B0D] border border-[#26262E] text-sm text-[#F4F3EF] placeholder:text-[#52525B] focus:outline-none focus:border-[#D4A044]"
                  />
                </div>
                <div className="sm:col-span-6">
                  <input
                    type="text"
                    value={barber.specialty}
                    onChange={(e) => updateBarber(barber.id, 'specialty', e.target.value)}
                    placeholder="Especialidad opcional (ej. Fade, barba clásica)"
                    aria-label={`Especialidad del barbero ${index + 1}`}
                    className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#0B0B0D] border border-[#26262E] text-sm text-[#F4F3EF] placeholder:text-[#52525B] focus:outline-none focus:border-[#D4A044]"
                  />
                </div>
                <div className="sm:col-span-1 flex justify-end">
                  <button
                    type="button"
                    disabled={barbers.length === 1}
                    onClick={() => removeBarber(barber.id)}
                    aria-label="Eliminar barbero"
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#71717A] hover:text-[#F87171] hover:bg-[#EF4444]/10 disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Servicios */}
        <section className="bg-[#141418] border border-[#26262E] rounded-2xl p-5 sm:p-7">
          <div className="flex items-center justify-between gap-4 mb-5">
            <div className="flex items-center gap-2.5">
              <Scissors className="w-5 h-5 text-[#D4A044]" />
              <h2 className="font-display text-2xl font-bold text-[#F4F3EF]">
                04. Servicios y precios USD ({services.length})
              </h2>
            </div>
            <button
              type="button"
              onClick={addService}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-lg bg-[#1C1C22] border border-[#26262E] text-xs font-semibold text-[#E5B45B] hover:border-[#D4A044]/60 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Agregar servicio
            </button>
          </div>

          <div className="space-y-3">
            {services.map((service, index) => (
              <div
                key={service.id}
                className="grid grid-cols-12 gap-3 pb-3 border-b border-[#26262E]/70 last:border-b-0 last:pb-0 items-end"
              >
                <div className="col-span-12 sm:col-span-6">
                  <label className="block text-[11px] text-[#71717A] mb-1">
                    Servicio {index + 1}
                  </label>
                  <input
                    type="text"
                    required
                    value={service.name}
                    onChange={(e) => updateService(service.id, 'name', e.target.value)}
                    placeholder="Ej. Corte degradado + cejas"
                    className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#0B0B0D] border border-[#26262E] text-sm text-[#F4F3EF] placeholder:text-[#52525B] focus:outline-none focus:border-[#D4A044]"
                  />
                </div>
                <div className="col-span-5 sm:col-span-3">
                  <label className="block text-[11px] text-[#71717A] mb-1">
                    Duración (min)
                  </label>
                  <input
                    type="number"
                    min={10}
                    max={240}
                    step={5}
                    required
                    value={service.duration_min}
                    onChange={(e) => updateService(service.id, 'duration_min', e.target.value)}
                    className="w-full min-h-[46px] px-3 rounded-xl bg-[#0B0B0D] border border-[#26262E] text-sm font-mono tabular-nums text-[#F4F3EF] focus:outline-none focus:border-[#D4A044]"
                  />
                </div>
                <div className="col-span-5 sm:col-span-2">
                  <label className="block text-[11px] text-[#71717A] mb-1">
                    Precio ($)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.5"
                    required
                    value={service.price_usd}
                    onChange={(e) => updateService(service.id, 'price_usd', e.target.value)}
                    className="w-full min-h-[46px] px-3 rounded-xl bg-[#0B0B0D] border border-[#26262E] text-sm font-mono tabular-nums text-[#E5B45B] focus:outline-none focus:border-[#D4A044]"
                  />
                </div>
                <div className="col-span-2 sm:col-span-1 flex justify-end">
                  <button
                    type="button"
                    disabled={services.length === 1}
                    onClick={() => removeService(service.id)}
                    aria-label="Eliminar servicio"
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#71717A] hover:text-[#F87171] hover:bg-[#EF4444]/10 disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        {submitError && (
          <div className="px-4 py-3.5 rounded-xl bg-[#EF4444]/10 border border-[#EF4444]/35 text-sm text-[#FCA5A5]">
            {submitError}
          </div>
        )}

        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-2">
          <p className="text-xs text-[#71717A] max-w-md text-center sm:text-left">
            Al registrarte, la barbería inicia con estado pendiente hasta que el administrador confirme el pago mensual.
          </p>
          <button
            type="submit"
            disabled={submitting}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-[54px] px-8 bg-[#D4A044] text-[#0B0B0D] font-bold text-sm rounded-xl hover:bg-[#E5B45B] active:scale-[0.98] disabled:opacity-60 transition-all cursor-pointer whitespace-nowrap"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Guardando registro...
              </>
            ) : (
              'Enviar registro de barbería'
            )}
          </button>
        </div>
      </form>
    </main>
  );
}
