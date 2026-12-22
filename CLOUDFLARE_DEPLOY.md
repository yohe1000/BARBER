# Despliegue de TurnoBarber en Cloudflare (Workers con Assets)

El proyecto ya está configurado para tu servicio **Cloudflare Worker (`barber`)** con archivos estáticos en `./dist` y la ruta de IA (`/api/parse-onboarding`) en `worker/index.ts`:

- `wrangler.toml` (`name = "barber"`, `main = "worker/index.ts"`, `[assets] directory = "./dist"`)
- `worker/index.ts` (maneja `/api/parse-onboarding` con `GEMINI_API_KEY` y sirve la SPA)
- `public/_headers` (cabeceras de seguridad y caché)
- `supabase/schema.sql` (esquema SQL de referencia para Supabase)

## Variables y secretos en Cloudflare

En **Cloudflare Dashboard → Workers y Pages → barber → Configuración → Variables y secretos**, agrega:

- `VITE_SUPABASE_URL` *(Texto)*: URL de tu proyecto Supabase
- `VITE_SUPABASE_ANON_KEY` *(Texto)*: clave pública anon de Supabase
- `VITE_ADMIN_PIN` *(Texto, opcional)*: PIN maestro del panel `/admin` (por defecto `2026`)
- `VITE_ADMIN_WHATSAPP` *(Texto, opcional)*: número de WhatsApp del admin con código `58`
- `GEMINI_API_KEY` *(Secreto)*: clave de Gemini para que funcione el botón de IA en `/registro`

> Nota: Las variables `VITE_*` se leen al momento de compilar (`npm run build`), así que también agrégalas en **Configuración → Compilación → Variables de compilación** si Cloudflare no las inyecta automáticamente en el paso de build.

## Comando de despliegue en Cloudflare

- **Build command**: `npm run build`
- **Deploy command**: `npx wrangler deploy`

Al subir estos cambios a tu repositorio de GitHub (`yohe1000/BARBER`), Cloudflare desplegará automáticamente sin el error `Missing entry-point to Worker script or to assets directory`.
