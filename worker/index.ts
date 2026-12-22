import { GoogleGenAI } from '@google/genai';

interface AssetsBinding {
  fetch(request: Request): Promise<Response>;
}

interface Env {
  ASSETS: AssetsBinding;
  GEMINI_API_KEY?: string;
}

const ONBOARDING_SCHEMA = {
  type: 'object',
  properties: {
    open_time: {
      type: 'string',
      description: 'Hora de apertura en formato 24h HH:MM, ej. "09:00".',
    },
    close_time: {
      type: 'string',
      description: 'Hora de cierre en formato 24h HH:MM, ej. "20:00".',
    },
    break_start: {
      type: 'string',
      description: 'Hora de inicio de almuerzo en formato 24h HH:MM, o cadena vacía si no hay almuerzo.',
    },
    break_end: {
      type: 'string',
      description: 'Hora de fin de almuerzo en formato 24h HH:MM, o cadena vacía si no hay almuerzo.',
    },
    slot_interval_min: {
      type: 'integer',
      description: 'Intervalo base de bloques de agenda en minutos (15, 20, 30, 45 o 60).',
    },
    barbers: {
      type: 'array',
      description: 'Lista de barberos extraídos del texto.',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Nombre del barbero.' },
          specialty: { type: 'string', description: 'Especialidad corta opcional.' },
        },
        required: ['name'],
      },
    },
    services: {
      type: 'array',
      description: 'Lista de servicios extraídos del texto con duración en minutos y precio en USD.',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Nombre del servicio en español.' },
          duration_min: { type: 'integer', description: 'Duración estimada en minutos.' },
          price_usd: { type: 'number', description: 'Precio en dólares USD.' },
        },
        required: ['name', 'duration_min', 'price_usd'],
      },
    },
  },
  required: ['open_time', 'close_time', 'slot_interval_min', 'barbers', 'services'],
};

function sanitizeTime(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (/^\d{2}:\d{2}$/.test(trimmed)) return trimmed;
  if (/^\d:\d{2}$/.test(trimmed)) return `0${trimmed}`;
  return fallback;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

async function handleParseOnboarding(request: Request, env: Env): Promise<Response> {
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Método no permitido.' }, 405);
  }

  try {
    let payload: { description?: unknown } = {};
    try {
      payload = (await request.json()) as { description?: unknown };
    } catch {
      return jsonResponse({ error: 'Solicitud JSON inválida.' }, 400);
    }

    const rawDescription = payload?.description;
    if (typeof rawDescription !== 'string' || rawDescription.trim().length < 5) {
      return jsonResponse(
        { error: 'Escribe una descripción breve de tus horarios, barberos y servicios.' },
        400
      );
    }

    if (rawDescription.length > 4000) {
      return jsonResponse(
        { error: 'La descripción es demasiado larga. Máximo 4000 caracteres.' },
        400
      );
    }

    if (!env?.GEMINI_API_KEY) {
      return jsonResponse(
        { error: 'Falta configurar el secreto GEMINI_API_KEY en Cloudflare Workers.' },
        503
      );
    }

    const ai = new GoogleGenAI({
      apiKey: env.GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        'Eres un asistente especializado en configurar barberías en Venezuela. Extrae horarios de apertura, cierre, descanso/almuerzo, intervalo de bloques en minutos (15, 20, 30, 45 o 60), lista de barberos (si solo dicen un número como "somos 3 barberos" sin nombres, crea nombres editables como "Barbero 1", "Barbero 2", "Barbero 3"), y lista de servicios con su duración en minutos y precio en USD. Usa formato de 24 horas HH:MM para todas las horas. Si no mencionan almuerzo, deja break_start y break_end como "". Si no mencionan duración de un servicio, estima una duración realista. Si no mencionan intervalo, usa 30 minutos.',
      input: rawDescription.trim(),
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: ONBOARDING_SCHEMA,
      },
      generation_config: {
        thinking_level: 'low',
      },
      store: false,
    });

    const jsonText = interaction.output_text?.trim();
    if (!jsonText) {
      return jsonResponse(
        { error: 'No se pudo interpretar la respuesta. Intenta redactarlo con más detalle.' },
        502
      );
    }

    const parsed = JSON.parse(jsonText);
    const allowedIntervals = [15, 20, 30, 45, 60];
    const interval = Number(parsed.slot_interval_min);
    const slot_interval_min = allowedIntervals.includes(interval) ? interval : 30;

    const normalized = {
      open_time: sanitizeTime(parsed.open_time, '09:00'),
      close_time: sanitizeTime(parsed.close_time, '20:00'),
      break_start: parsed.break_start ? sanitizeTime(parsed.break_start, '') : '',
      break_end: parsed.break_end ? sanitizeTime(parsed.break_end, '') : '',
      slot_interval_min,
      barbers: Array.isArray(parsed.barbers)
        ? parsed.barbers
            .filter((b: { name?: unknown }) => b && typeof b.name === 'string' && b.name.trim())
            .slice(0, 30)
            .map((b: { name: string; specialty?: unknown }) => ({
              name: b.name.trim().slice(0, 80),
              specialty: typeof b.specialty === 'string' ? b.specialty.trim().slice(0, 100) : '',
            }))
        : [],
      services: Array.isArray(parsed.services)
        ? parsed.services
            .filter((s: { name?: unknown }) => s && typeof s.name === 'string' && s.name.trim())
            .slice(0, 40)
            .map((s: { name: string; duration_min?: unknown; price_usd?: unknown }) => ({
              name: s.name.trim().slice(0, 80),
              duration_min: Math.max(10, Math.min(240, Math.round(Number(s.duration_min) || 30))),
              price_usd: Math.max(0, Math.min(500, Math.round((Number(s.price_usd) || 0) * 100) / 100)),
            }))
        : [],
    };

    return jsonResponse({ data: normalized });
  } catch (err: unknown) {
    console.error('Cloudflare Worker error:', err);
    return jsonResponse(
      { error: 'No pudimos procesar tu descripción en este momento. Intenta de nuevo.' },
      500
    );
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/api/parse-onboarding') {
      return handleParseOnboarding(request, env);
    }

    if (url.pathname.startsWith('/api/')) {
      return jsonResponse({ error: 'Ruta API no encontrada.' }, 404);
    }

    return env.ASSETS.fetch(request);
  },
};
