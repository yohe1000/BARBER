import React, { useState } from 'react';
import { ArrowRight, CalendarCheck, Clock, ShieldCheck, Scissors, Smartphone, Zap } from 'lucide-react';
import { navigateTo } from '../lib/router';
import { slugifyBarbershop } from '../lib/venezuela';

const HERO_IMAGE = '/src/assets/images/hero_barbershop_dark_1797974303527.jpg';
const CRAFT_IMAGE = '/src/assets/images/barber_craft_fade_1797974303816.jpg';
const TOOLS_IMAGE = '/src/assets/images/barber_tools_brass_1797974304949.jpg';

export function HomePage() {
  const [quickSlug, setQuickSlug] = useState('');
  const [imgFailed, setImgFailed] = useState<Record<string, boolean>>({});

  const handleOpenBooking = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = slugifyBarbershop(quickSlug);
    if (!clean) return;
    navigateTo(`/b/${clean}`);
  };

  return (
    <main className="bg-[#0B0B0D] text-[#F4F3EF]">
      {/* Hero Split */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 pb-14 lg:pt-16 lg:pb-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="text-xs font-medium text-[#E5B45B] tracking-wide mb-4">
              Agenda y turnos en tiempo real · Hecho para Venezuela
            </p>
            <h1 className="font-display text-5xl sm:text-6xl lg:text-[64px] font-bold leading-[0.98] tracking-tight text-[#F4F3EF]">
              Control total de cada silla y cada turno.
            </h1>
            <p className="mt-5 text-base sm:text-lg text-[#A1A1AA] leading-relaxed max-w-xl">
              Tus clientes reservan en tres toques desde su teléfono sin crear cuentas. Tu equipo gestiona la fila en vivo y avisa al siguiente cliente por WhatsApp al instante.
            </p>

            <div className="mt-8 flex flex-col sm:flex-row gap-3">
              <button
                type="button"
                onClick={() => navigateTo('/registro')}
                className="inline-flex items-center justify-center gap-2 min-h-[50px] px-6 bg-[#D4A044] text-[#0B0B0D] font-semibold text-sm rounded-xl hover:bg-[#E5B45B] active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap"
              >
                Registrar mi barbería
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => navigateTo('/panel')}
                className="inline-flex items-center justify-center gap-2 min-h-[50px] px-6 bg-[#141418] text-[#F4F3EF] border border-[#26262E] font-medium text-sm rounded-xl hover:bg-[#1C1C22] hover:border-[#3F3F4A] active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap"
              >
                Entrar al panel barbero
              </button>
            </div>

            {/* Quick client link jump */}
            <form onSubmit={handleOpenBooking} className="mt-8 pt-7 border-t border-[#26262E] max-w-md">
              <label htmlFor="quick-slug" className="block text-xs font-medium text-[#A1A1AA] mb-2">
                ¿Ya tienes el enlace de tu barbería?
              </label>
              <div className="flex gap-2">
                <div className="flex-1 flex items-center bg-[#141418] border border-[#26262E] rounded-xl px-3 min-h-[46px] focus-within:border-[#D4A044]">
                  <span className="font-mono text-xs text-[#71717A] mr-1 select-none">/b/</span>
                  <input
                    id="quick-slug"
                    type="text"
                    value={quickSlug}
                    onChange={(e) => setQuickSlug(e.target.value)}
                    placeholder="elite-barber"
                    className="w-full bg-transparent text-sm text-[#F4F3EF] placeholder:text-[#52525B] focus:outline-none font-mono"
                  />
                </div>
                <button
                  type="submit"
                  className="min-h-[46px] px-4 rounded-xl bg-[#1C1C22] border border-[#26262E] text-sm font-medium text-[#F4F3EF] hover:border-[#D4A044] hover:text-[#E5B45B] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Ver agenda
                </button>
              </div>
            </form>
          </div>

          <div className="lg:col-span-6 relative rounded-2xl overflow-hidden bg-[#141418] border border-[#26262E] min-h-[280px] sm:min-h-[380px] lg:min-h-0">
            {!imgFailed.hero ? (
              <img
                src={HERO_IMAGE}
                alt="Interior elegante de una barbería moderna con sillas clásicas y luces ámbar"
                referrerPolicy="no-referrer"
                onError={() => setImgFailed((prev) => ({ ...prev, hero: true }))}
                className="w-full h-full object-cover lg:h-full"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-[#1C1C22] to-[#0B0B0D] p-8 text-center">
                <Scissors className="w-10 h-10 text-[#D4A044] mb-3" />
                <p className="font-display text-2xl font-semibold text-[#F4F3EF]">TurnoBarber Studio</p>
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-[#0B0B0D]/85 via-[#0B0B0D]/20 to-transparent" />
            <div className="absolute bottom-5 left-5 right-5 flex items-end justify-between gap-4">
              <div>
                <p className="font-display text-2xl sm:text-3xl font-bold text-[#F4F3EF] leading-tight">
                  Cero filas perdidas.
                </p>
                <p className="text-xs sm:text-sm text-[#D4D4D8] mt-1">
                  Agenda calculada automáticamente según duración real, almuerzo y citas en vivo.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Four Access Modules */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 border-t border-[#26262E]">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
          <div>
            <p className="text-xs font-medium text-[#E5B45B] mb-2">Plataforma completa</p>
            <h2 className="font-display text-3xl sm:text-4xl font-bold text-[#F4F3EF]">
              Cuatro módulos hechos para operar rápido
            </h2>
          </div>
          <p className="text-sm text-[#A1A1AA] max-w-md">
            Cada vista está pensada para el teléfono primero, con botones amplios y respuestas instantáneas.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <button
            type="button"
            onClick={() => navigateTo('/registro')}
            className="text-left group bg-[#141418] border border-[#26262E] rounded-2xl p-6 hover:border-[#D4A044]/60 transition-colors cursor-pointer flex flex-col justify-between min-h-[210px]"
          >
            <div>
              <Zap className="w-5 h-5 text-[#D4A044] mb-4" />
              <h3 className="font-display text-2xl font-bold text-[#F4F3EF] mb-2">
                Registro con IA
              </h3>
              <p className="text-sm text-[#A1A1AA] leading-relaxed">
                Describe tu barbería en un párrafo y rellena horarios, barberos, duraciones y precios USD al instante.
              </p>
            </div>
            <span className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold text-[#E5B45B] group-hover:translate-x-0.5 transition-transform">
              Abrir registro <ArrowRight className="w-3.5 h-3.5" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              const target = slugifyBarbershop(quickSlug) || 'elite-barber';
              navigateTo(`/b/${target}`);
            }}
            className="text-left group bg-[#141418] border border-[#26262E] rounded-2xl p-6 hover:border-[#D4A044]/60 transition-colors cursor-pointer flex flex-col justify-between min-h-[210px]"
          >
            <div>
              <Smartphone className="w-5 h-5 text-[#D4A044] mb-4" />
              <h3 className="font-display text-2xl font-bold text-[#F4F3EF] mb-2">
                Reserva en 3 pasos
              </h3>
              <p className="text-sm text-[#A1A1AA] leading-relaxed">
                Enlace público por barbería (/b/:slug) sin registro de usuario, con cálculo exacto de huecos libres.
              </p>
            </div>
            <span className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold text-[#E5B45B] group-hover:translate-x-0.5 transition-transform">
              Probar vista cliente <ArrowRight className="w-3.5 h-3.5" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => navigateTo('/panel')}
            className="text-left group bg-[#141418] border border-[#26262E] rounded-2xl p-6 hover:border-[#D4A044]/60 transition-colors cursor-pointer flex flex-col justify-between min-h-[210px]"
          >
            <div>
              <Clock className="w-5 h-5 text-[#D4A044] mb-4" />
              <h3 className="font-display text-2xl font-bold text-[#F4F3EF] mb-2">
                Modo Silla en vivo
              </h3>
              <p className="text-sm text-[#A1A1AA] leading-relaxed">
                Cola sincronizada en tiempo real. Al terminar un corte, envía aviso directo por WhatsApp al próximo cliente.
              </p>
            </div>
            <span className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold text-[#E5B45B] group-hover:translate-x-0.5 transition-transform">
              Entrar al panel <ArrowRight className="w-3.5 h-3.5" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => navigateTo('/admin')}
            className="text-left group bg-[#141418] border border-[#26262E] rounded-2xl p-6 hover:border-[#D4A044]/60 transition-colors cursor-pointer flex flex-col justify-between min-h-[210px]"
          >
            <div>
              <ShieldCheck className="w-5 h-5 text-[#D4A044] mb-4" />
              <h3 className="font-display text-2xl font-bold text-[#F4F3EF] mb-2">
                Panel Super-Admin
              </h3>
              <p className="text-sm text-[#A1A1AA] leading-relaxed">
                Activa o suspende barberías, confirma pagos sumando 30 días de vigencia y copia sus enlaces públicos.
              </p>
            </div>
            <span className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold text-[#E5B45B] group-hover:translate-x-0.5 transition-transform">
              Abrir admin <ArrowRight className="w-3.5 h-3.5" />
            </span>
          </button>
        </div>
      </section>

      {/* Editorial Feature Pair */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-16 border-t border-[#26262E]">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-stretch">
          <div className="bg-[#141418] border border-[#26262E] rounded-2xl overflow-hidden flex flex-col">
            <div className="aspect-[4/3] w-full bg-[#1C1C22] overflow-hidden">
              {!imgFailed.craft ? (
                <img
                  src={CRAFT_IMAGE}
                  alt="Barbero realizando un corte degradado con máquina negra y detalles dorados"
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed((prev) => ({ ...prev, craft: true }))}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center">
                  <CalendarCheck className="w-10 h-10 text-[#D4A044]" />
                </div>
              )}
            </div>
            <div className="p-6 sm:p-7">
              <p className="text-xs font-medium text-[#A1A1AA] mb-1.5">Notificaciones directas</p>
              <h3 className="font-display text-2xl sm:text-3xl font-bold text-[#F4F3EF]">
                WhatsApp optimizado para Venezuela
              </h3>
              <p className="mt-2.5 text-sm text-[#A1A1AA] leading-relaxed">
                Cada número (0414, 0424, 0412, 0416 o 0426) se formatea automáticamente al código +58 para abrir WhatsApp en un toque sin bloqueos en navegadores móviles.
              </p>
            </div>
          </div>

          <div className="bg-[#141418] border border-[#26262E] rounded-2xl overflow-hidden flex flex-col">
            <div className="aspect-[4/3] w-full bg-[#1C1C22] overflow-hidden">
              {!imgFailed.tools ? (
                <img
                  src={TOOLS_IMAGE}
                  alt="Herramientas de barbería en latón y negro mate sobre piedra volcánica oscura"
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed((prev) => ({ ...prev, tools: true }))}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center">
                  <Scissors className="w-10 h-10 text-[#D4A044]" />
                </div>
              )}
            </div>
            <div className="p-6 sm:p-7">
              <p className="text-xs font-medium text-[#A1A1AA] mb-1.5">Control de suscripciones</p>
              <h3 className="font-display text-2xl sm:text-3xl font-bold text-[#F4F3EF]">
                Activación mensual sin fricciones
              </h3>
              <p className="mt-2.5 text-sm text-[#A1A1AA] leading-relaxed">
                Cada barbería se registra pendiente de pago y al confirmar por WhatsApp activas su agenda por 30 días desde el panel administrador.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-[#26262E] py-8 mt-6">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#71717A]">
          <p>TurnoBarber · Gestión SaaS multi-tenant para barberías en Venezuela</p>
          <div className="flex items-center gap-5">
            <a
              href="#/registro"
              onClick={(e) => {
                e.preventDefault();
                navigateTo('/registro');
              }}
              className="hover:text-[#F4F3EF] transition-colors"
            >
              Registro
            </a>
            <a
              href="#/panel"
              onClick={(e) => {
                e.preventDefault();
                navigateTo('/panel');
              }}
              className="hover:text-[#F4F3EF] transition-colors"
            >
              Panel Barbero
            </a>
            <a
              href="#/admin"
              onClick={(e) => {
                e.preventDefault();
                navigateTo('/admin');
              }}
              className="hover:text-[#F4F3EF] transition-colors"
            >
              Admin
            </a>
          </div>
        </div>
      </footer>
    </main>
  );
}
