import React, { useState } from 'react';
import { CheckCircle2, Loader2, Plus, Save, Trash2 } from 'lucide-react';
import { getSupabaseClient } from '../../lib/supabase';
import { normalizeTimeHHMM } from '../../lib/scheduling';
import { Barber, Barbershop, Service } from '../../types/database';

interface SettingsTabProps {
  shop: Barbershop;
  barbers: Barber[];
  services: Service[];
  onShopUpdated: (updated: Barbershop) => void;
  onBarbersUpdated: (updated: Barber[]) => void;
  onServicesUpdated: (updated: Service[]) => void;
}

export function SettingsTab({
  shop,
  barbers,
  services,
  onShopUpdated,
  onBarbersUpdated,
  onServicesUpdated,
}: SettingsTabProps) {
  const [openTime, setOpenTime] = useState(normalizeTimeHHMM(shop.open_time) || '09:00');
  const [closeTime, setCloseTime] = useState(normalizeTimeHHMM(shop.close_time) || '20:00');
  const [breakStart, setBreakStart] = useState(normalizeTimeHHMM(shop.break_start));
  const [breakEnd, setBreakEnd] = useState(normalizeTimeHHMM(shop.break_end));
  const [slotIntervalMin, setSlotIntervalMin] = useState(String(shop.slot_interval_min || 30));
  const [phone, setPhone] = useState(shop.phone || '');
  const [address, setAddress] = useState(shop.address || '');
  const [accessPin, setAccessPin] = useState(shop.access_pin || '');

  const [savingShop, setSavingShop] = useState(false);
  const [shopFeedback, setShopFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  // Add Barber
  const [newBarberName, setNewBarberName] = useState('');
  const [newBarberSpecialty, setNewBarberSpecialty] = useState('');
  const [barberBusy, setBarberBusy] = useState(false);

  // Add Service
  const [newServiceName, setNewServiceName] = useState('');
  const [newServiceDuration, setNewServiceDuration] = useState('30');
  const [newServicePrice, setNewServicePrice] = useState('10');
  const [serviceBusy, setServiceBusy] = useState(false);

  // Feedback
  const [teamMsg, setTeamMsg] = useState('');

  const handleSaveShop = async (e: React.FormEvent) => {
    e.preventDefault();
    setShopFeedback(null);
    if (accessPin.trim().length < 4) {
      setShopFeedback({ type: 'err', text: 'El PIN debe tener al menos 4 caracteres.' });
      return;
    }

    setSavingShop(true);
    try {
      const supabase = getSupabaseClient();
      const updates = {
        open_time: openTime,
        close_time: closeTime,
        break_start: breakStart || null,
        break_end: breakEnd || null,
        slot_interval_min: Number(slotIntervalMin) || 30,
        phone: phone.trim(),
        address: address.trim() || null,
        access_pin: accessPin.trim(),
      };

      const { data, error } = await supabase
        .from('barbershops')
        .update(updates)
        .eq('id', shop.id)
        .select('*')
        .single();

      if (error) throw error;
      onShopUpdated(data as Barbershop);
      setShopFeedback({ type: 'ok', text: 'Horarios y datos actualizados correctamente.' });
    } catch (err: unknown) {
      setShopFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Error guardando ajustes.',
      });
    } finally {
      setSavingShop(false);
    }
  };

  const handleAddBarber = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBarberName.trim()) return;
    setBarberBusy(true);
    setTeamMsg('');
    try {
      const supabase = getSupabaseClient();
      let inserted: Barber | null = null;
      const fullAttempt = await supabase
        .from('barbers')
        .insert({
          barbershop_id: shop.id,
          name: newBarberName.trim(),
          specialty: newBarberSpecialty.trim() || null,
          is_active: true,
        })
        .select('*')
        .single();

      if (fullAttempt.error) {
        const minAttempt = await supabase
          .from('barbers')
          .insert({ barbershop_id: shop.id, name: newBarberName.trim() })
          .select('*')
          .single();
        if (minAttempt.error) throw minAttempt.error;
        inserted = minAttempt.data as Barber;
      } else {
        inserted = fullAttempt.data as Barber;
      }

      if (inserted) {
        onBarbersUpdated([...barbers, inserted]);
      }
      setNewBarberName('');
      setNewBarberSpecialty('');
      setTeamMsg('Barbero agregado.');
    } catch (err: unknown) {
      setTeamMsg(err instanceof Error ? err.message : 'No se pudo agregar el barbero.');
    } finally {
      setBarberBusy(false);
    }
  };

  const handleRemoveBarber = async (barberId: string) => {
    if (barbers.length <= 1) {
      setTeamMsg('Debes mantener al menos un barbero activo.');
      return;
    }
    setBarberBusy(true);
    setTeamMsg('');
    try {
      const supabase = getSupabaseClient();
      const { error } = await supabase
        .from('barbers')
        .update({ is_active: false })
        .eq('id', barberId);

      if (error) {
        const del = await supabase.from('barbers').delete().eq('id', barberId);
        if (del.error) throw del.error;
      }
      onBarbersUpdated(barbers.filter((b) => b.id !== barberId));
      setTeamMsg('Barbero desactivado.');
    } catch (err: unknown) {
      setTeamMsg(err instanceof Error ? err.message : 'Error eliminando barbero.');
    } finally {
      setBarberBusy(false);
    }
  };

  const handleAddService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newServiceName.trim()) return;
    setServiceBusy(true);
    setTeamMsg('');
    try {
      const supabase = getSupabaseClient();
      const payload = {
        barbershop_id: shop.id,
        name: newServiceName.trim(),
        duration_min: Math.max(10, Math.round(Number(newServiceDuration) || 30)),
        price_usd: Math.max(0, Number(newServicePrice) || 0),
        is_active: true,
      };
      const attempt = await supabase.from('services').insert(payload).select('*').single();
      let inserted: Service;
      if (attempt.error) {
        const minAttempt = await supabase
          .from('services')
          .insert({
            barbershop_id: shop.id,
            name: payload.name,
            duration_min: payload.duration_min,
            price_usd: payload.price_usd,
          })
          .select('*')
          .single();
        if (minAttempt.error) throw minAttempt.error;
        inserted = minAttempt.data as Service;
      } else {
        inserted = attempt.data as Service;
      }
      onServicesUpdated([...services, inserted]);
      setNewServiceName('');
      setNewServiceDuration('30');
      setNewServicePrice('10');
      setTeamMsg('Servicio agregado.');
    } catch (err: unknown) {
      setTeamMsg(err instanceof Error ? err.message : 'No se pudo agregar el servicio.');
    } finally {
      setServiceBusy(false);
    }
  };

  const handleUpdateServicePrice = async (
    svc: Service,
    durationMin: number,
    priceUsd: number
  ) => {
    setServiceBusy(true);
    setTeamMsg('');
    try {
      const supabase = getSupabaseClient();
      const { error } = await supabase
        .from('services')
        .update({ duration_min: durationMin, price_usd: priceUsd })
        .eq('id', svc.id);
      if (error) throw error;
      onServicesUpdated(
        services.map((s) =>
          s.id === svc.id ? { ...s, duration_min: durationMin, price_usd: priceUsd } : s
        )
      );
      setTeamMsg(`"${svc.name}" actualizado.`);
    } catch (err: unknown) {
      setTeamMsg(err instanceof Error ? err.message : 'Error actualizando servicio.');
    } finally {
      setServiceBusy(false);
    }
  };

  const handleRemoveService = async (serviceId: string) => {
    if (services.length <= 1) {
      setTeamMsg('Debes mantener al menos un servicio.');
      return;
    }
    setServiceBusy(true);
    setTeamMsg('');
    try {
      const supabase = getSupabaseClient();
      const { error } = await supabase
        .from('services')
        .update({ is_active: false })
        .eq('id', serviceId);
      if (error) {
        const del = await supabase.from('services').delete().eq('id', serviceId);
        if (del.error) throw del.error;
      }
      onServicesUpdated(services.filter((s) => s.id !== serviceId));
      setTeamMsg('Servicio eliminado.');
    } catch (err: unknown) {
      setTeamMsg(err instanceof Error ? err.message : 'Error eliminando servicio.');
    } finally {
      setServiceBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Horarios y datos */}
      <form
        onSubmit={handleSaveShop}
        className="bg-[#141418] border border-[#26262E] rounded-2xl p-5 sm:p-6 space-y-5"
      >
        <h2 className="font-display text-2xl font-bold text-[#F4F3EF]">
          Horarios, contacto y PIN
        </h2>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3.5">
          <div>
            <label className="block text-xs text-[#A1A1AA] mb-1">Apertura</label>
            <input
              type="time"
              value={openTime}
              onChange={(e) => setOpenTime(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl bg-[#0B0B0D] border border-[#26262E] text-sm font-mono text-[#F4F3EF] focus:outline-none focus:border-[#D4A044]"
            />
          </div>
          <div>
            <label className="block text-xs text-[#A1A1AA] mb-1">Cierre</label>
            <input
              type="time"
              value={closeTime}
              onChange={(e) => setCloseTime(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl bg-[#0B0B0D] border border-[#26262E] text-sm font-mono text-[#F4F3EF] focus:outline-none focus:border-[#D4A044]"
            />
          </div>
          <div>
            <label className="block text-xs text-[#A1A1AA] mb-1">Inicio almuerzo</label>
            <input
              type="time"
              value={breakStart}
              onChange={(e) => setBreakStart(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl bg-[#0B0B0D] border border-[#26262E] text-sm font-mono text-[#F4F3EF] focus:outline-none focus:border-[#D4A044]"
            />
          </div>
          <div>
            <label className="block text-xs text-[#A1A1AA] mb-1">Fin almuerzo</label>
            <input
              type="time"
              value={breakEnd}
              onChange={(e) => setBreakEnd(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl bg-[#0B0B0D] border border-[#26262E] text-sm font-mono text-[#F4F3EF] focus:outline-none focus:border-[#D4A044]"
            />
          </div>
          <div className="col-span-2 sm:col-span-1">
            <label className="block text-xs text-[#A1A1AA] mb-1">Intervalo</label>
            <select
              value={slotIntervalMin}
              onChange={(e) => setSlotIntervalMin(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl bg-[#0B0B0D] border border-[#26262E] text-sm font-mono text-[#F4F3EF] focus:outline-none focus:border-[#D4A044]"
            >
              <option value="15">15 min</option>
              <option value="20">20 min</option>
              <option value="30">30 min</option>
              <option value="45">45 min</option>
              <option value="60">60 min</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div>
            <label className="block text-xs text-[#A1A1AA] mb-1">WhatsApp</label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0B0B0D] border border-[#26262E] text-sm font-mono text-[#F4F3EF] focus:outline-none focus:border-[#D4A044]"
            />
          </div>
          <div>
            <label className="block text-xs text-[#A1A1AA] mb-1">Dirección</label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0B0B0D] border border-[#26262E] text-sm text-[#F4F3EF] focus:outline-none focus:border-[#D4A044]"
            />
          </div>
          <div>
            <label className="block text-xs text-[#A1A1AA] mb-1">PIN de acceso</label>
            <input
              type="text"
              inputMode="numeric"
              minLength={4}
              value={accessPin}
              onChange={(e) => setAccessPin(e.target.value.replace(/\s/g, ''))}
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0B0B0D] border border-[#26262E] text-sm font-mono tracking-widest text-[#F4F3EF] focus:outline-none focus:border-[#D4A044]"
            />
          </div>
        </div>

        {shopFeedback && (
          <p
            className={`text-xs flex items-center gap-1.5 ${
              shopFeedback.type === 'ok' ? 'text-[#4ADE80]' : 'text-[#F87171]'
            }`}
          >
            {shopFeedback.type === 'ok' && <CheckCircle2 className="w-4 h-4" />}
            {shopFeedback.text}
          </p>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingShop}
            className="inline-flex items-center gap-2 min-h-[46px] px-5 rounded-xl bg-[#D4A044] text-[#0B0B0D] text-sm font-bold hover:bg-[#E5B45B] disabled:opacity-60 cursor-pointer"
          >
            {savingShop ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            Guardar cambios
          </button>
        </div>
      </form>

      {teamMsg && (
        <div
          role="status"
          className="px-4 py-2.5 rounded-xl bg-[#D4A044]/10 border border-[#D4A044]/35 text-xs text-[#E5B45B]"
        >
          {teamMsg}
        </div>
      )}

      {/* Barberos CRUD */}
      <section className="bg-[#141418] border border-[#26262E] rounded-2xl p-5 sm:p-6 space-y-4">
        <h2 className="font-display text-2xl font-bold text-[#F4F3EF]">
          Barberos activos ({barbers.length})
        </h2>

        <div className="divide-y divide-[#26262E]">
          {barbers.map((barber) => (
            <div key={barber.id} className="py-3 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#F4F3EF] truncate">{barber.name}</p>
                {barber.specialty && (
                  <p className="text-xs text-[#A1A1AA] truncate">{barber.specialty}</p>
                )}
              </div>
              <button
                type="button"
                disabled={barberBusy || barbers.length <= 1}
                onClick={() => handleRemoveBarber(barber.id)}
                aria-label={`Eliminar a ${barber.name}`}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#71717A] hover:text-[#F87171] hover:bg-[#EF4444]/10 disabled:opacity-30 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>

        <form onSubmit={handleAddBarber} className="pt-2 grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          <input
            type="text"
            required
            value={newBarberName}
            onChange={(e) => setNewBarberName(e.target.value)}
            placeholder="Nuevo barbero"
            className="sm:col-span-5 min-h-[44px] px-3.5 rounded-xl bg-[#0B0B0D] border border-[#26262E] text-sm text-[#F4F3EF] placeholder:text-[#52525B] focus:outline-none focus:border-[#D4A044]"
          />
          <input
            type="text"
            value={newBarberSpecialty}
            onChange={(e) => setNewBarberSpecialty(e.target.value)}
            placeholder="Especialidad (opcional)"
            className="sm:col-span-5 min-h-[44px] px-3.5 rounded-xl bg-[#0B0B0D] border border-[#26262E] text-sm text-[#F4F3EF] placeholder:text-[#52525B] focus:outline-none focus:border-[#D4A044]"
          />
          <button
            type="submit"
            disabled={barberBusy}
            className="sm:col-span-2 inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 rounded-xl bg-[#1C1C22] border border-[#26262E] text-xs font-semibold text-[#E5B45B] hover:border-[#D4A044]/60 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Añadir
          </button>
        </form>
      </section>

      {/* Servicios CRUD */}
      <section className="bg-[#141418] border border-[#26262E] rounded-2xl p-5 sm:p-6 space-y-4">
        <h2 className="font-display text-2xl font-bold text-[#F4F3EF]">
          Servicios y tarifas ({services.length})
        </h2>

        <div className="divide-y divide-[#26262E]">
          {services.map((svc) => (
            <ServiceEditorRow
              key={svc.id}
              service={svc}
              busy={serviceBusy}
              canDelete={services.length > 1}
              onSave={(dur, price) => handleUpdateServicePrice(svc, dur, price)}
              onDelete={() => handleRemoveService(svc.id)}
            />
          ))}
        </div>

        <form onSubmit={handleAddService} className="pt-2 grid grid-cols-12 gap-2.5">
          <input
            type="text"
            required
            value={newServiceName}
            onChange={(e) => setNewServiceName(e.target.value)}
            placeholder="Nuevo servicio (ej. Barba express)"
            className="col-span-12 sm:col-span-6 min-h-[44px] px-3.5 rounded-xl bg-[#0B0B0D] border border-[#26262E] text-sm text-[#F4F3EF] placeholder:text-[#52525B] focus:outline-none focus:border-[#D4A044]"
          />
          <input
            type="number"
            min={10}
            step={5}
            value={newServiceDuration}
            onChange={(e) => setNewServiceDuration(e.target.value)}
            aria-label="Duración minutos"
            className="col-span-4 sm:col-span-2 min-h-[44px] px-3 rounded-xl bg-[#0B0B0D] border border-[#26262E] text-sm font-mono text-[#F4F3EF] focus:outline-none focus:border-[#D4A044]"
          />
          <input
            type="number"
            min={0}
            step="0.5"
            value={newServicePrice}
            onChange={(e) => setNewServicePrice(e.target.value)}
            aria-label="Precio USD"
            className="col-span-4 sm:col-span-2 min-h-[44px] px-3 rounded-xl bg-[#0B0B0D] border border-[#26262E] text-sm font-mono text-[#E5B45B] focus:outline-none focus:border-[#D4A044]"
          />
          <button
            type="submit"
            disabled={serviceBusy}
            className="col-span-4 sm:col-span-2 inline-flex items-center justify-center gap-1 min-h-[44px] px-3 rounded-xl bg-[#1C1C22] border border-[#26262E] text-xs font-semibold text-[#E5B45B] hover:border-[#D4A044]/60 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Añadir
          </button>
        </form>
      </section>
    </div>
  );
}

function ServiceEditorRow({
  service,
  busy,
  canDelete,
  onSave,
  onDelete,
}: {
  service: Service;
  busy: boolean;
  canDelete: boolean;
  onSave: (durationMin: number, priceUsd: number) => void;
  onDelete: () => void;
}) {
  const [dur, setDur] = useState(String(service.duration_min));
  const [price, setPrice] = useState(String(service.price_usd));
  const dirty = Number(dur) !== service.duration_min || Number(price) !== Number(service.price_usd);

  return (
    <div className="py-3 grid grid-cols-12 gap-2.5 items-center">
      <div className="col-span-12 sm:col-span-5 text-sm font-medium text-[#F4F3EF] truncate">
        {service.name}
      </div>
      <div className="col-span-4 sm:col-span-2 flex items-center gap-1">
        <input
          type="number"
          min={10}
          step={5}
          value={dur}
          onChange={(e) => setDur(e.target.value)}
          className="w-full min-h-[40px] px-2.5 rounded-lg bg-[#0B0B0D] border border-[#26262E] text-xs font-mono tabular-nums text-[#F4F3EF] focus:outline-none focus:border-[#D4A044]"
        />
        <span className="text-[11px] text-[#71717A] shrink-0">min</span>
      </div>
      <div className="col-span-4 sm:col-span-2 flex items-center gap-1">
        <span className="text-[11px] text-[#71717A] shrink-0">$</span>
        <input
          type="number"
          min={0}
          step="0.5"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          className="w-full min-h-[40px] px-2.5 rounded-lg bg-[#0B0B0D] border border-[#26262E] text-xs font-mono tabular-nums text-[#E5B45B] focus:outline-none focus:border-[#D4A044]"
        />
      </div>
      <div className="col-span-4 sm:col-span-3 flex items-center justify-end gap-1.5">
        {dirty && (
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              onSave(Math.max(10, Math.round(Number(dur) || 30)), Math.max(0, Number(price) || 0))
            }
            className="min-h-[38px] px-2.5 rounded-lg bg-[#D4A044] text-[#0B0B0D] text-[11px] font-bold cursor-pointer"
          >
            Guardar
          </button>
        )}
        <button
          type="button"
          disabled={busy || !canDelete}
          onClick={onDelete}
          aria-label={`Eliminar ${service.name}`}
          className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-[#71717A] hover:text-[#F87171] hover:bg-[#EF4444]/10 disabled:opacity-30 cursor-pointer"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
