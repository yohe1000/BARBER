# Despliegue de TurnoBarber en Cloudflare Pages

El proyecto ya incluye los archivos necesarios para desplegarse directamente en **Cloudflare Pages** con soporte para el asistente de IA mediante **Cloudflare Pages Functions** (`functions/api/parse-onboarding.ts`):

- `wrangler.toml` (configuración del proyecto y `nodejs_compat`)
- `public/_redirects` (rutas SPA + `/api/*`)
- `public/_headers` (cabeceras de seguridad y caché)
- `functions/api/parse-onboarding.ts` (función serverless para Gemini AI)
- `supabase/schema.sql` (esquema SQL de referencia para Supabase)

## Opción 1: Subir conectando GitHub (recomendado)

1. Exporta o sube este repositorio a GitHub.
2. En **Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git**.
3. Selecciona tu repositorio y configura:
   - **Framework preset**: `Vite`
   - **Build command**: `npm run build`
   - **Build output directory**: `dist`
4. En **Settings → Variables and Secrets**, agrega:
   - `VITE_SUPABASE_URL` *(Texto)*: URL de tu proyecto Supabase
   - `VITE_SUPABASE_ANON_KEY` *(Texto)*: clave pública anon de Supabase
   - `VITE_ADMIN_PIN` *(Texto, opcional)*: PIN maestro del panel `/admin` (por defecto `2026`)
   - `VITE_ADMIN_WHATSAPP` *(Texto, opcional)*: número de WhatsApp del admin con código `58`
   - `GEMINI_API_KEY` *(Secret / Encrypted)*: clave de Gemini para que funcione el botón de IA en `/registro`
5. Haz clic en **Save and Deploy**.

## Opción 2: Subir desde tu computadora con Wrangler CLI

```bash
npm install
npm run build
npx wrangler pages deploy dist --project-name=turnobarber
```

Luego configura las mismas variables y el secreto `GEMINI_API_KEY` en **Cloudflare Dashboard → Workers & Pages → turnobarber → Settings → Variables and Secrets** y vuelve a desplegar.

## Notas de Supabase

- Si aún no has creado las tablas, ejecuta `supabase/schema.sql` en el SQL Editor de Supabase.
- Asegúrate de habilitar las políticas RLS adecuadas para tu modelo de negocio y verificar que `appointments` esté incluido en la publicación `supabase_realtime`.
