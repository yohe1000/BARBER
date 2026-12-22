import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Download, MessageCircle } from 'lucide-react';
import { buildWhatsAppLink, getPublicBookingUrl } from '../../lib/venezuela';
import { Barbershop } from '../../types/database';

interface ShareQrTabProps {
  shop: Barbershop;
}

export function ShareQrTab({ shop }: ShareQrTabProps) {
  const publicUrl = getPublicBookingUrl(shop.slug);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedKey, setCopiedKey] = useState<'link' | 'promo' | null>(null);

  const promoMessage = `Reserva tu turno en ${shop.name} en menos de 30 segundos y sin hacer fila:\n${publicUrl}`;

  useEffect(() => {
    let mounted = true;
    QRCode.toDataURL(publicUrl, {
      width: 640,
      margin: 2,
      color: {
        dark: '#0B0B0D',
        light: '#F4F3EF',
      },
    })
      .then((url) => {
        if (mounted) setQrDataUrl(url);
      })
      .catch((err) => console.error('Error generating QR:', err));
    return () => {
      mounted = false;
    };
  }, [publicUrl]);

  const copyText = async (text: string, key: 'link' | 'promo') => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
      {/* QR Card */}
      <div className="md:col-span-5 bg-[#141418] border border-[#26262E] rounded-2xl p-6 flex flex-col items-center text-center">
        <div className="bg-[#F4F3EF] p-3 rounded-2xl w-56 h-56 flex items-center justify-center">
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt={`Código QR para reservar en ${shop.name}`}
              className="w-full h-full object-contain rounded-lg"
            />
          ) : (
            <div className="text-xs text-[#52525B]">Generando QR...</div>
          )}
        </div>

        <p className="font-display text-2xl font-bold text-[#F4F3EF] mt-5">{shop.name}</p>
        <p className="text-xs text-[#A1A1AA] mt-1">
          Escanea para agendar tu turno desde el teléfono
        </p>

        {qrDataUrl && (
          <a
            href={qrDataUrl}
            download={`qr-${shop.slug}.png`}
            className="mt-5 w-full inline-flex items-center justify-center gap-2 min-h-[48px] px-4 rounded-xl bg-[#D4A044] text-[#0B0B0D] text-sm font-bold hover:bg-[#E5B45B] transition-colors"
          >
            <Download className="w-4 h-4" />
            Descargar QR para imprimir
          </a>
        )}
      </div>

      {/* Share Tools */}
      <div className="md:col-span-7 space-y-5">
        <div className="bg-[#141418] border border-[#26262E] rounded-2xl p-5 sm:p-6">
          <h2 className="font-display text-2xl font-bold text-[#F4F3EF] mb-2">
            Enlace directo de reservas
          </h2>
          <p className="text-xs text-[#A1A1AA] mb-4">
            Pon este link en tu biografía de Instagram, estados de WhatsApp o envíalo directamente a tus clientes.
          </p>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="flex-1 min-h-[46px] px-3.5 rounded-xl bg-[#0B0B0D] border border-[#26262E] flex items-center overflow-x-auto">
              <span className="font-mono text-xs text-[#E5B45B] whitespace-nowrap">
                {publicUrl}
              </span>
            </div>
            <button
              type="button"
              onClick={() => copyText(publicUrl, 'link')}
              className="inline-flex items-center justify-center gap-2 min-h-[46px] px-5 rounded-xl bg-[#1C1C22] border border-[#26262E] text-xs font-semibold text-[#F4F3EF] hover:border-[#D4A044]/60 cursor-pointer whitespace-nowrap shrink-0"
            >
              {copiedKey === 'link' ? (
                <>
                  <Check className="w-4 h-4 text-[#4ADE80]" />
                  Copiado
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" />
                  Copiar link
                </>
              )}
            </button>
          </div>
        </div>

        <div className="bg-[#141418] border border-[#26262E] rounded-2xl p-5 sm:p-6">
          <h3 className="font-display text-2xl font-bold text-[#F4F3EF] mb-2">
            Texto listo para redes y estados
          </h3>
          <p className="p-3.5 rounded-xl bg-[#0B0B0D] border border-[#26262E] text-xs text-[#D4D4D8] whitespace-pre-line leading-relaxed font-mono">
            {promoMessage}
          </p>

          <div className="mt-4 flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              onClick={() => copyText(promoMessage, 'promo')}
              className="flex-1 inline-flex items-center justify-center gap-2 min-h-[46px] px-4 rounded-xl bg-[#1C1C22] border border-[#26262E] text-xs font-semibold text-[#F4F3EF] hover:border-[#D4A044]/60 cursor-pointer"
            >
              {copiedKey === 'promo' ? (
                <>
                  <Check className="w-4 h-4 text-[#4ADE80]" />
                  Texto copiado
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" />
                  Copiar mensaje
                </>
              )}
            </button>
            <a
              href={buildWhatsAppLink('', promoMessage)}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 inline-flex items-center justify-center gap-2 min-h-[46px] px-4 rounded-xl bg-[#22C55E] text-[#0B0B0D] text-xs font-bold hover:bg-[#34D399] transition-colors"
            >
              <MessageCircle className="w-4 h-4" />
              Compartir en WhatsApp
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
