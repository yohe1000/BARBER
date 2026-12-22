import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '1mb' }));

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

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
          specialty: { type: 'string', description: 'Especialidad corta opcional, ej. "Fade y barba".' },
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

app.post('/api/parse-onboarding', async (req, res) => {
  try {
    const rawDescription = req.body?.description;
    if (typeof rawDescription !== 'string' || rawDescription.trim().length < 5) {
      res.status(400).json({
        error: 'Escribe una descripción breve de tus horarios, barberos y servicios.',
      });
      return;
    }

    if (rawDescription.length > 4000) {
      res.status(400).json({
        error: 'La descripción es demasiado larga. Máximo 4000 caracteres.',
      });
      return;
    }

    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'La clave de Gemini no está configurada en el servidor. Puedes revisarla en Settings > Secrets.',
      });
      return;
    }

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        'Eres un asistente especializado en configurar barberías en Venezuela. Extrae horarios de apertura, cierre, descanso/almuerzo, intervalo de bloques en minutos (15, 20, 30, 45 o 60), lista de barberos (si solo dicen un número como "somos 3 barberos" sin nombres, crea nombres placeholder editables como "Barbero 1", "Barbero 2", "Barbero 3"), y lista de servicios con su duración en minutos y precio en USD. Usa formato de 24 horas HH:MM para todas las horas. Si no mencionan almuerzo, deja break_start y break_end como "". Si no mencionan duración de un servicio, estima una duración realista (ej. Corte 30 min, Barba 20 min, Combo 45-60 min). Si no mencionan intervalo de bloques, usa 30 minutos.',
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
      res.status(502).json({
        error: 'No se pudo interpretar la respuesta del asistente. Intenta redactarlo con más detalle.',
      });
      return;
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

    res.json({ data: normalized });
  } catch (err: unknown) {
    console.error('Error parsing onboarding with Gemini:', err);
    const message = err instanceof Error ? err.message : 'Error al procesar con IA';
    res.status(500).json({
      error: message.includes('API_KEY')
        ? 'Error de configuración de Gemini. Verifica tu clave en Settings > Secrets.'
        : 'No pudimos procesar tu descripción en este momento. Intenta de nuevo.',
    });
  }
});

async function startServer() {
  const port = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`TurnoBarber server listening on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
