export type AppointmentStatus =
  | 'pendiente'
  | 'en_silla'
  | 'completado'
  | 'no_show'
  | 'bloqueado';

export interface Barbershop {
  id: string;
  name: string;
  slug: string;
  owner_name: string;
  phone: string;
  address: string | null;
  access_pin: string;
  open_time: string;
  close_time: string;
  break_start: string | null;
  break_end: string | null;
  slot_interval_min: number;
  is_active: boolean;
  subscription_ends_at: string | null;
  created_at?: string;
}

export interface Barber {
  id: string;
  barbershop_id: string;
  name: string;
  specialty?: string | null;
  is_active?: boolean;
  created_at?: string;
}

export interface Service {
  id: string;
  barbershop_id: string;
  name: string;
  duration_min: number;
  price_usd: number;
  is_active?: boolean;
  created_at?: string;
}

export interface Appointment {
  id: string;
  barbershop_id: string;
  barber_id: string;
  service_id: string | null;
  client_name: string;
  client_phone: string;
  appointment_date: string;
  start_time: string;
  end_time: string;
  status: AppointmentStatus;
  notes?: string | null;
  created_at?: string;
}

export interface ParsedOnboardingConfig {
  open_time: string;
  close_time: string;
  break_start: string;
  break_end: string;
  slot_interval_min: number;
  barbers: Array<{ name: string; specialty: string }>;
  services: Array<{ name: string; duration_min: number; price_usd: number }>;
}

export type ShopSubscriptionStatus = 'activa' | 'pendiente' | 'vencida';
