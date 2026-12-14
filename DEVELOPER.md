# NexoCorp — Manual del Desarrollador

Este documento describe el estado **real y verificado** del proyecto (build limpio con `npx tsc --noEmit` y `npm run build`, sin mocks residuales en las páginas que se describen como "reales"). Si algo de lo que sigue deja de ser cierto, es que el código avanzó y este archivo quedó desactualizado — corrígelo en el mismo cambio que modifique el comportamiento.

## 1. Stack

Next.js 14 (App Router) · TypeScript · Tailwind CSS · Supabase (PostgreSQL + Auth + Storage) · Google Gemini Vision · `@react-pdf/renderer`.

No hay un store de datos simulados de respaldo: la app necesita Supabase configurado para funcionar.

## 2. Puesta en marcha

```bash
npm install
cp .env.example .env.local   # completa tus credenciales (ver abajo)
npm run dev
```

### Variables de entorno (`.env.local`)

| Variable | Para qué |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | URL de tu proyecto Supabase |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (o `..._ANON_KEY`) | Clave pública — segura de exponer en el navegador, **no** es un secreto |
| `SUPABASE_SERVICE_ROLE_KEY` | Secreto solo del servidor para invitar y administrar usuarios. Nunca uses `NEXT_PUBLIC_` ni lo expongas al navegador |
| `GEMINI_API_KEY` | Google AI Studio, capa gratuita — para el Escáner de Facturas |
| `GEMINI_MODEL` | Opcional. Ver nota de modelos más abajo |
| `NEXT_PUBLIC_DEFAULT_WHATSAPP_COUNTRY_CODE` | Opcional, por defecto `57` |

### Base de datos — correr en este orden exacto

En el SQL Editor de tu proyecto Supabase:

1. `supabase/schema.sql` — tablas base + RLS
2. `supabase/migrations/20260918_master_import_schema.sql` — importador Excel, catálogo de productos, Storage
3. `supabase/migrations/20260919_fix_role_constraint.sql` — habilita el rol `admin`
4. `supabase/migrations/20260920_consolidate_schema.sql` — resuelve el desfase de nombres de columna entre los dos archivos anteriores (ver §5)
5. `supabase/migrations/20260920_user_avatar.sql` — foto de perfil
6. `supabase/migrations/20260921_atomic_sale_transaction.sql` — venta transaccional
7. `supabase/migrations/20260922_business_membership_security.sql` — bootstrap del negocio, RLS de perfiles y gestión segura del equipo
8. `supabase/migrations/20260923_customer_full_name_alignment.sql` — alinea `customers` con `full_name`, `city` y `category`; conserva los valores existentes y renombra `name` solo cuando `full_name` todavía no existe

La migración 20260922 requiere que los perfiles existentes tengan `business_id` y roles válidos, que cada negocio tenga al menos un `owner` activo y que los `slug` no estén duplicados. Si los datos no cumplen estas condiciones, se detiene para que se corrijan antes de continuar. Hace backfills y cambios de permisos/políticas; no borra filas.

La migración de clientes no puede reconstruir nombres reales a partir de códigos como `CLI-001`: verifica y corrige esos valores con una fuente confiable antes de modificar datos. Las relaciones de ventas importadas solo quedan asociadas si el archivo aporta un `customer_id` UUID válido.

## 3. Arquitectura

**No hay una capa central de "store" para datos de negocio.** Cada página que necesita datos reales:
1. Obtiene el usuario con `supabase.auth.getUser()`
2. Resuelve su `business_id` vía `profiles`
3. Consulta/escribe directo contra Supabase

Este patrón está en `stock/page.tsx`, `venta-rapida/page.tsx`, `fiados/page.tsx`, `clientes/page.tsx`, `caja-dian/page.tsx`, `configuracion/page.tsx`, `mobile/page.tsx` y `add-product-dialog.tsx`. Es repetitivo (cada página vuelve a resolver el mismo `business_id`) pero es explícito y fácil de seguir — una mejora futura razonable es extraer esa resolución a un hook compartido (`useBusinessContext()`), **no** volver a un store centralizado tipo Redux/Zustand con datos de negocio en memoria (ese fue el diseño original de demostración, y es precisamente lo que se reemplazó).

`src/store/` ya no contiene datos de negocio — solo quedan ahí, si acaso, piezas de estado de UI pura, si las hay.

El layout `app/app/layout.tsx` sí resuelve la identidad (`AppIdentity`: nombre, negocio, rol, avatar) **una vez, en el servidor**, y la pasa como prop a `AppShell` — por eso el header no repite esa consulta.

### Sesión y middleware

`src/middleware.ts` protege **todo** `/app/*` (antes solo protegía `/app/dashboard` — ver §6, Hallazgos de auditoría). Usa `@supabase/ssr` con `createServerClient` y refresca la sesión en cada request llamando a `supabase.auth.getUser()`, lo que dispara el callback `setAll` que reescribe las cookies.

### Registro y administración del equipo

El registro público envía los datos del negocio como metadata de Auth. El trigger `bootstrap_business_for_auth_signup` crea el negocio y el perfil `owner` en una misma operación de base de datos; el cliente no puede elegir `business_id` ni `role`. Las invitaciones llevan una marca distinta y no disparan el bootstrap de un negocio nuevo.

`src/app/api/business/users/route.ts` expone `GET` (listar miembros), `POST` (invitar por correo y asignar rol) y `PATCH` (cambiar rol). Las tres operaciones requieren sesión y perfil `owner` activo; el servidor deriva el negocio desde ese perfil. El Service Role Key solo se usa allí. La migración limita los cambios de perfil desde el cliente a `full_name` y `avatar_url`, y evita retirar o degradar al último propietario activo.

En Configuración, solo `owner` ve el formulario de invitación y el listado del negocio activo. Se muestra el estado `invited` hasta confirmar el correo y `active` después de que Auth confirme la dirección. El propietario puede cambiar los roles `owner`, `admin` y `cashier`; la UI deshabilita la degradación del único propietario activo y la base de datos también la bloquea para protegerse de solicitudes directas o concurrentes. Los roles no propietarios ven un aviso sin controles de administración.

### Pruebas manuales contra Supabase (usar un proyecto de desarrollo)

Antes de probar, aplica todas las migraciones en orden, incluida `20260922_business_membership_security.sql`; configura `SUPABASE_SERVICE_ROLE_KEY` solo en el entorno de servidor y habilita el proveedor de correo/plantillas y las URL de redirección de Supabase Auth. Usa dos negocios de prueba y correos que controles. No pruebes la protección del último propietario en producción.

1. **Invitación:** inicia sesión como `owner`, abre **Configuración → Equipo del negocio** e invita un correo nuevo con un rol inicial. La pantalla debe confirmar el envío y mostrar `Invitación pendiente`. En Supabase Auth, comprueba que existe el usuario invitado con el correo correcto y que aún no tiene `email_confirmed_at`. En `public.profiles`, confirma que `id` coincide con el `id` de Auth, que `email`, `full_name`, `role` y `business_id` son los esperados y que `status = 'invited'`.
2. **Confirmación:** abre el enlace recibido y completa la aceptación. En Auth, verifica `email_confirmed_at`; en `public.profiles`, verifica que el mismo perfil pasa a `status = 'active'` sin cambiar de negocio ni de rol.
3. **Cambio de rol:** desde el propietario, cambia un miembro entre `cashier`, `admin` y `owner`. La interfaz debe mostrar éxito y el cambio debe reflejarse en `public.profiles.role`; no debe crearse otra fila en Auth ni cambiar `business_id`. Vuelve a iniciar sesión con ese usuario (o refresca su sesión) para comprobar las opciones visibles según el rol.
4. **Último propietario:** en un negocio que tenga exactamente un `owner` activo, el control de su propio rol debe estar deshabilitado. En el entorno de prueba, intenta además el `PATCH /api/business/users` autenticado para degradarlo; debe responder `409` con el mensaje de conservar un propietario activo. Confirma que el perfil sigue como `owner` y `active`. Después, comprueba que sí es posible cambiar el rol cuando queda otro propietario activo.
5. **Acceso por rol:** confirma que `owner` ve y usa la gestión del equipo; `admin` y `cashier` no ven controles y reciben `403` si intentan llamar la API de usuarios. Comprueba también las rutas y acciones de la aplicación que corresponden a cada rol, incluida Configuración.
6. **Aislamiento por negocio:** con dos negocios de prueba, invita miembros a ambos. Cada propietario debe listar únicamente los perfiles de su propio `business_id`; un intento de cambiar desde el negocio A el usuario del negocio B debe responder `404` y no modificarlo. Verifica que `business_id` no cambió en ninguna operación.

Consulta de solo lectura para comprobar perfiles:

```sql
select id, email, full_name, business_id, role, status, created_at
from public.profiles
where email in ('owner-prueba@example.com', 'miembro-prueba@example.com')
order by email;
```

En Auth, compara `auth.users.id` y `auth.users.email` con el perfil, además de `email_confirmed_at` (y `invited_at`, si está disponible en el proyecto). No expongas ni pegues la clave `SUPABASE_SERVICE_ROLE_KEY` en el navegador, SQL compartido, capturas o logs.

## 4. Venta Rápida — transacción atómica

`venta-rapida/page.tsx` llama a una única función RPC, `register_sale_transaction` (ver migración `20260921`), que inserta la venta, sus ítems, descuenta el stock de cada producto y suma el total al acumulado DIAN del negocio — todo en **una sola transacción de Postgres**. Si cualquier paso falla, todo se revierte solo; no queda una venta huérfana sin ítems.

No reemplaces esto por llamadas sueltas desde el cliente (`insert` en `sales`, luego `insert` en `sale_items`, luego `update` en `products`) — eso es exactamente el bug que esta función resuelve.

## 5. Por qué hay dos archivos de esquema (y cuál manda)

`schema.sql` (original) y `20260918_master_import_schema.sql` (posterior) nombran algunas columnas distinto para los mismos conceptos:

| Concepto | `schema.sql` | Migración 20260918 |
|---|---|---|
| Precio de venta | `sale_price` | `price` |
| Costo | `cost_price` | `cost` |
| Stock | `stock_quantity` | `stock` |
| Tipo de gasto | `type` | `expense_type` |

**La migración `20260920_consolidate_schema.sql` es la que resuelve esto** — agrega las columnas que falten y las rellena desde las antiguas con `coalesce`, sin borrar nada. Todo el código nuevo (venta rápida, stock, escáner de facturas) **escribe usando los nombres nuevos** (`price`, `cost`, `stock`, `expense_type`) y, donde lee, acepta ambos con un *fallback* defensivo:

```ts
Number(row.price ?? row.sale_price ?? 0)
```

Si agregas una página nueva que toque `products`, `purchases` o `operating_expenses`, sigue este mismo patrón de lectura defensiva hasta que decidas hacer una limpieza definitiva (borrar las columnas viejas) — cosa que **no** se ha hecho todavía porque requeriría confirmar contra la base de datos real que ningún dato vive solo en la columna antigua.

## 6. Importador de Excel (36 hojas)

`import-master-dialog.tsx` reconoce hojas por nombre normalizado y las reparte así:

- **14 hojas con tabla dedicada**: Clientes, Inventario, Proveedores, Distribuidores, Compras, Ventas, Detalle_Ventas, Detalle_Compras, Devoluciones, Fiados_Creditos, Cuentas_Por_Pagar, Movimientos_Caja, Gastos_Costos, Presupuesto, Empleados, KPIs.
- **El resto** (Datos_Empresa, Segmentacion_Clientes, Pagos_Creditos, Otros_Ingresos, Convenios, Patrocinios, Campañas_Marketing, Promociones, Rendimiento_Vendedores, Sucursales, Entregas, Fidelizacion, Historial_Precios, Metas_Negocio, Calendario, Alertas, Resumen_Ejecutivo, Validacion_Datos, README) cae en `excel_import_rows` (JSONB) — no se pierde, pero no tiene columnas propias todavía.

`sortSheetNamesForImport()` procesa primero las hojas "padre" (Clientes, Proveedores, Inventario, Ventas, Compras) antes que sus detalles, para que las referencias por nombre encuentren el registro ya creado.

**Bug corregido en esta entrega**: `Movimientos_Inventario`, `Detalle_Compras` y `Devoluciones` tenían un mapeador dedicado más abajo en el archivo, pero una lista de "genérico" más arriba las interceptaba primero — el mapeador nunca se ejecutaba. Si ves ese patrón (una hoja con lógica dedicada que nunca parece aplicarse), revisa el orden de los `if` en `resolveTarget`.

### Carga masiva de imágenes de productos

`bulk-product-image-upload.tsx` procesa un ZIP con `manifest.csv` en la raíz y extrae solo los archivos referenciados. Cada fila usa `sku` o, si está vacío, el nombre exacto; todas las búsquedas y actualizaciones filtran por el `business_id` activo. Las imágenes se guardan bajo `product-images/{business_id}/...` y `image_url` recibe su URL pública. Los límites son 5 MB por imagen, 1 MB para el manifiesto y 100 MB para el ZIP y el total de imágenes descomprimidas.

No requiere `SUPABASE_SERVICE_ROLE_KEY`: usa la sesión autenticada del navegador. Verifica que el bucket `product-images` exista como público, que Storage permita insertar objetos solo cuando la primera carpeta coincide con el negocio del perfil y que RLS permita actualizar `products` del mismo negocio. La subida individual de `ImageUploader` sigue usando ese bucket y esas políticas.

## 7. Escáner de Facturas (Gemini Vision)

`app/api/scan-invoice/route.ts` recibe la foto, llama a Gemini pidiendo JSON estructurado (`responseMimeType: "application/json"`) y devuelve proveedor + ítems. `escanear-factura/page.tsx` deja revisar/editar antes de confirmar, y al confirmar inserta la compra y suma stock directo contra Supabase.

⚠️ **El nombre del modelo de Gemini no está fijo a propósito.** Google retira modelos cada pocas semanas — `gemini-1.5-flash` y `gemini-2.0-flash` ya no existen; `gemini-2.5-flash` se apaga el 16 de octubre de 2026. El valor por defecto en el código es `gemini-3.5-flash`; si el escáner empieza a devolver error 404, revisa <https://ai.google.dev/gemini-api/docs/models> y pon el nombre vigente en `GEMINI_MODEL`.

## 8. Roles

Tres roles: `owner`, `admin`, `cashier` (constraint de base de datos corregida en la migración `20260919`). `QUICK_ACTIONS` (botones del Modo Mostrador) y `NAV_ITEMS` (sidebar) usan el mismo esquema `minRole` con orden `owner(3) > admin(2) > cashier(1)` — si agregas una sección nueva, sigue ese mismo patrón en vez de un booleano `ownerOnly` (el booleano no distingue `admin`, y fue parte de lo que se corrigió).

## 9. Lo que SÍ está conectado a datos reales

Auth (login/registro/recuperar contraseña) · Dashboard financiero · Stock/Inventario (con Guardián de Incompatibilidades y fotos) · Venta Rápida (transaccional, con cambio) · Escáner de Facturas (Gemini real) · Fiados · Clientes · Caja & DIAN · Configuración (avatar y gestión segura del equipo) · Catálogo público · Importador maestro de Excel.

## 10. Lo que falta — no está construido, no lo des por hecho

- **Motor de Inteligencia Financiera / Analítica con IA** (`/api/ai/analyze-report`, `/app/app/analitica-ia`): no existe ningún archivo todavía.
- **Offline-first real** (IndexedDB/Dexie + cola de sincronización `useSyncQueue`): no existe. El Service Worker actual (`public/sw.js`) solo cachea recursos estáticos del mismo origen por seguridad (ver nota abajo) — nunca cacheó ni cacheará datos de Supabase.
- **Capacitor / app nativa instalable**: cero archivos (`capacitor.config.ts`, `android/`, `ios/` no existen). Ver manual de usuario para la opción PWA ("Agregar a pantalla de inicio"), que sí funciona hoy y no requiere nada de esto.

## 11. Seguridad — hallazgos corregidos en esta auditoría

- El middleware solo protegía `/app/dashboard`; todo `/app/*` quedaba alcanzable sin sesión. Corregido.
- `src/utils/supabase/middleware.ts` era un archivo huérfano (boilerplate del quickstart oficial de Supabase, nunca importado por el `middleware.ts` real). Eliminado — no lo recrees, el `middleware.ts` real ya es autosuficiente.
- El Service Worker original cacheaba cualquier `GET`, incluidas respuestas de Supabase y páginas con datos financieros — riesgo real en una tablet de mostrador compartida entre turnos/usuarios. La versión actual solo cachea JS/CSS con hash y assets públicos del mismo origen; nunca `/api/`, nunca otro origen, nunca una navegación autenticada.

## 12. Calidad de código

`tsconfig.json` tiene `noUnusedLocals` y `noUnusedParameters` activados — `next build` los trata como error fatal, no advertencia. Si agregas una importación y luego la quitas, bórrala también de la lista de imports o el build se rompe.

## 13. Troubleshooting

**"supabaseUrl is required" al hacer build** → falta `.env.local`. La app está diseñada para requerir Supabase real; no hay modo offline de respaldo para el build.

**El escáner de facturas da 404** → el modelo de Gemini se retiró. Ver §7.

**Una venta no descontó stock** → revisa que la migración `20260921` esté corrida; sin la función `register_sale_transaction`, la llamada RPC falla completa (por diseño — es mejor que falle entera a que descuente a medias).
