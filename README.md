# NexoCorp

ERP y POS en la nube para comercios locales — farmacias, restaurantes, ferreterías, peluquerías y más de 20 sectores. Next.js 14 · TypeScript · Tailwind CSS · Supabase (PostgreSQL + Auth + Storage) · Google Gemini Vision.

📘 **[Manual del Desarrollador](./DEVELOPER.md)** — arquitectura, variables de entorno, orden de migraciones, por qué hay dos esquemas y cuál manda, el importador de 36 hojas, la transacción atómica de venta, y qué falta por construir.

📗 **[Manual del Usuario](./USER_GUIDE.md)** — cómo vender, escanear facturas, llevar fiados, leer el Radar DIAN e instalar NexoCorp en el celular.

## Puesta en marcha

```bash
npm install
cp .env.example .env.local   # completa tus credenciales de Supabase y Gemini
npm run dev
```

La app requiere Supabase configurado — no tiene modo de datos simulados de respaldo. Antes de tu primer `npm run dev`, corre las migraciones de `supabase/` en el orden que indica el Manual del Desarrollador.

## Estado del proyecto

✅ **Conectado a datos reales**: autenticación, dashboard financiero, inventario, venta rápida (transaccional, con cambio), escáner de facturas con IA (Gemini), fiados, clientes, caja/DIAN, configuración con avatar, catálogo público, importador maestro de Excel.

⚠️ **No construido todavía**: motor de analítica con IA, sincronización offline real (IndexedDB), app móvil nativa instalable (Capacitor) — hoy la vía mobile es instalar NexoCorp como PWA desde el navegador (ver Manual del Usuario, §12).

Detalle completo, con qué se corrigió y por qué, en el Manual del Desarrollador.

## Seguridad del repositorio

`.gitignore` excluye `.env*`. Si importas datos desde un Excel con información real del negocio, agrega también sus extensiones antes de tu primer commit:

```gitignore
*.xlsx
*.xls
*.csv
```

Si el archivo ya se alcanzó a subir a Git alguna vez, agregarlo al `.gitignore` no lo borra del historial — usa `git rm --cached archivo.xlsx` (o `git filter-repo`/BFG si ya hiciste push).
