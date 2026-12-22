import { AlertCircle } from 'lucide-react';
import { isSupabaseConfigured } from '../lib/supabase';

interface SupabaseNoticeProps {
  compact?: boolean;
}

export function SupabaseNotice({ compact = false }: SupabaseNoticeProps) {
  if (isSupabaseConfigured) return null;

  return (
    <div
      role="status"
      className={`flex items-start gap-3 rounded-xl border border-[#D4A044]/35 bg-[#D4A044]/10 text-[#F4F3EF] ${
        compact ? 'px-3.5 py-2.5 text-xs' : 'px-4 py-3.5 text-sm'
      }`}
    >
      <AlertCircle className="w-4 h-4 text-[#E5B45B] shrink-0 mt-0.5" />
      <p className="leading-relaxed text-[#E4E4E7]">
        Conexión pendiente con la base de datos. Configura{' '}
        <span className="font-mono text-[#E5B45B]">VITE_SUPABASE_URL</span> y{' '}
        <span className="font-mono text-[#E5B45B]">VITE_SUPABASE_ANON_KEY</span> en tus variables de
        entorno para guardar y consultar registros en vivo.
      </p>
    </div>
  );
}
