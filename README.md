# NexoCorp ERP

> **Plataforma ERP, POS omnicanal e inteligencia artificial para PYMEs y comercios.**
> Centraliza ventas, inventario, compras, cartera y seguimiento fiscal en una aplicación web adaptable e instalable como PWA.

![Next.js 14](https://img.shields.io/badge/Next.js-14.2.35-000000?style=for-the-badge&logo=nextdotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-3.4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL%20%2B%20RLS-3FCF8E?style=for-the-badge&logo=supabase&logoColor=white)
![Google Gemini](https://img.shields.io/badge/Google-Gemini%20Vision-8E75B2?style=for-the-badge&logo=googlegemini&logoColor=white)
![PWA](https://img.shields.io/badge/PWA-Instalable-5A0FC8?style=for-the-badge&logo=pwa&logoColor=white)
![Licencia](https://img.shields.io/badge/Licencia-Propietaria%20%2F%20Uso%20restringido-red?style=for-the-badge)

NexoCorp es un ERP/POS para comercios locales. La aplicación combina operación desde navegador y PWA, datos multiempresa en Supabase y extracción asistida por Gemini para registrar facturas. La PWA se puede instalar, pero **la sincronización de ventas sin conexión y una aplicación móvil nativa todavía no están implementadas**.

## Índice

- [Qué es NexoCorp](#qué-es-nexocorp)
- [Arquitectura del sistema](#arquitectura-del-sistema)
- [Módulos y funcionalidades](#módulos-y-funcionalidades)
- [Stack tecnológico](#stack-tecnológico)
- [Estructura del proyecto](#estructura-del-proyecto)
- [Requisitos previos](#requisitos-previos)
- [Instalación local](#instalación-local)
- [Variables de entorno](#variables-de-entorno)
- [Supabase: esquema y migraciones](#supabase-esquema-y-migraciones)
- [Comandos disponibles](#comandos-disponibles)
- [Pruebas funcionales](#pruebas-funcionales)
- [Seguridad y roles](#seguridad-y-roles)
- [Alcance actual y roadmap](#alcance-actual-y-roadmap)
- [Documentación complementaria](#documentación-complementaria)
- [Autoría y contribución](#autoría-y-contribución)

## Qué es NexoCorp

NexoCorp busca simplificar la operación diaria de tiendas, farmacias, restaurantes, ferreterías, peluquerías y otros comercios. La aplicación incluye:

- Ventas con actualización transaccional del inventario.
- Compras capturadas desde facturas con extracción de datos mediante Gemini Vision.
- Inventario con fotos individuales y carga masiva de imágenes por ZIP, alertas, clientes, fiados y paneles financieros.
- Historial de ventas con relación a `customers.full_name`, exportación CSV y recibo PDF de la venta recién registrada.
- Acceso por roles y separación de datos por negocio mediante políticas RLS.
- Diseño adaptable a escritorio y teléfono, con instalación PWA.

La información fiscal del Radar DIAN es orientativa; no reemplaza asesoría contable ni determina obligaciones tributarias.

## Arquitectura del sistema

```mermaid
flowchart LR
    client["Cliente web / móvil PWA<br/>Next.js 14 App Router<br/>Tailwind CSS"]
    api["API Routes del servidor<br/>/api/scan-invoice<br/>/api/business/users"]
    auth["Supabase Auth"]
    db[("Supabase PostgreSQL<br/>business_id + políticas RLS")]
    storage["Supabase Storage<br/>imágenes y avatares"]
    gemini["Google Gemini Vision API"]

    client -->|"Inicio de sesión y sesión"| auth
    client -->|"Consultas de negocio protegidas por RLS"| db
    client -->|"Solicitudes de servidor"| api
    api -->|"Valida la sesión"| auth
    api -->|"Invitaciones y administración de usuarios"| auth
    api -->|"Operaciones privilegiadas solo desde servidor"| db
    auth -->|"Triggers de registro y confirmación"| db
    client -->|"Carga de archivos autorizada"| storage
    api -->|"Imagen de factura"| gemini
```

Las páginas de negocio consultan Supabase con la sesión del usuario y filtran por el `business_id` de su perfil. Las políticas RLS vuelven a validar el alcance en PostgreSQL. Las operaciones que requieren privilegios de administración pasan por API Routes del servidor; sus claves no deben exponerse al navegador.

## Módulos y funcionalidades

| Módulo | Ruta | Funcionalidad y capacidades |
|---|---|---|
| Dashboard ejecutivo | `/app/dashboard` | Indicadores financieros, tendencias de ingresos y gastos, alertas de inventario y búsqueda de ventas/facturas. Acceso según rol. |
| Modo Mostrador / POS | `/app/pos` | Accesos de operación para el personal de caja, adaptados al uso rápido en el comercio. |
| Venta Rápida | `/app/venta-rapida` | Carrito, cantidades, descuentos, monto recibido y cambio. La confirmación usa la RPC transaccional `register_sale_transaction`. |
| Historial de ventas | `/app/ventas` | Tabla de ventas con nombre relacionado desde `customers.full_name`, búsqueda por recibo/fecha y descarga CSV. Muestra hasta 12 ventas recientes; la búsqueda se aplica a los registros cargados. |
| Compras y escáner con IA | `/app/escanear-factura` | Analiza una imagen con Gemini Vision; permite revisar los datos extraídos antes de registrar la compra y actualizar existencias. La navegación muestra este módulo como **Compras**. |
| Inventario | `/app/stock` | Productos con miniatura, niveles mínimos, alertas de bajo stock y vencimiento, controles sanitarios y carga masiva ZIP de imágenes (solo `owner`). |
| Clientes | `/app/clientes` | Listado, búsqueda y accesos de contacto por teléfono, correo o WhatsApp. La vista actual no incluye un formulario propio de alta/edición. |
| Fiados / cartera | `/app/fiados` | Registro y seguimiento de deudas, vencimientos, pagos y recordatorios preparados para WhatsApp. |
| Caja y Radar Fiscal DIAN | `/app/caja-dian` | Movimientos e indicadores relacionados con ventas y seguimiento fiscal. No sustituye a un contador. |
| Catálogo | `/catalogo` | Renderiza productos e imágenes del negocio cuando hay sesión. Sin sesión o ante fallos de carga presenta datos de ejemplo; aún no es un catálogo público por negocio. |
| Configuración y equipo | `/app/configuracion` | Perfil, negocio, importación maestra y gestión de miembros/roles. Solo `owner` administra invitaciones y roles. |
| Registro e inicio de sesión | `/registro`, `/login`, `/recuperar`, `/restablecer` | Registro de negocio, autenticación y recuperación de acceso. |

Las API Routes incluidas son `POST /api/scan-invoice` y `GET`, `POST`, `PATCH /api/business/users`.

> **Nombres de clientes:** Clientes, Fiados, Venta Rápida, Ventas, CSV y recibos usan `public.customers.full_name`. Si una venta no tiene `customer_id`, se muestra **Consumidor final**; si el ID existe pero no se obtiene nombre, **Cliente no encontrado**. Un valor guardado como `CLI-001` se mostrará literalmente: la aplicación no puede inferir el nombre real.

## Stack tecnológico

| Capa | Tecnologías |
|---|---|
| Frontend y UI | Next.js 14 App Router, React 18, TypeScript, Tailwind CSS, Radix UI, Lucide y Recharts. |
| Backend y API | Route Handlers de Next.js, `@supabase/ssr` y `@supabase/supabase-js`. |
| Datos y seguridad | Supabase PostgreSQL, Supabase Auth, Storage y políticas Row Level Security (RLS) con aislamiento por `business_id`. |
| Inteligencia artificial | Google Gemini Vision para extraer proveedor y productos desde imágenes de facturas. |
| Archivos y utilidades | `@react-pdf/renderer` para recibos PDF, `xlsx` y PapaParse para importación/CSV, `fflate` para descomprimir ZIP en el navegador y `date-fns` para fechas. |
| Calidad | TypeScript, ESLint con `eslint-config-next` y verificación de tipos con `npx tsc --noEmit`. El proyecto no declara un script `npm test`. |

## Estructura del proyecto

```text
.
├── src/
│   ├── app/
│   │   ├── api/
│   │   │   ├── business/users/route.ts    # Gestión de miembros
│   │   │   └── scan-invoice/route.ts      # Extracción con Gemini
│   │   ├── app/                           # Área autenticada del ERP
│   │   │   ├── caja-dian/
│   │   │   ├── clientes/
│   │   │   ├── configuracion/
│   │   │   ├── dashboard/
│   │   │   ├── escanear-factura/
│   │   │   ├── fiados/
│   │   │   ├── mobile/
│   │   │   ├── pos/
│   │   │   ├── stock/
│   │   │   ├── venta-rapida/
│   │   │   └── ventas/
│   │   ├── catalogo/                      # Catálogo público
│   │   ├── login/
│   │   ├── recuperar/                     # Recuperación de acceso
│   │   ├── registro/
│   │   ├── restablecer/
│   │   ├── globals.css
│   │   └── layout.tsx
│   ├── components/
│   │   ├── dashboard/
│   │   │   ├── buscador-ventas.tsx        # Tabla y exportación CSV
│   │   │   ├── bulk-product-image-upload.tsx # ZIP, manifest.csv y Storage
│   │   │   └── catalogo-preview.tsx       # Vista previa del catálogo
│   │   ├── landing/                       # Página pública
│   │   ├── shared/
│   │   │   ├── product-image.tsx          # Imagen con placeholder ante error
│   │   │   ├── receipt-view.tsx           # Recibo visible y descarga PDF
│   │   │   └── import-master-dialog.tsx   # Importación maestra
│   │   └── ui/                            # Controles reutilizables
│   ├── hooks/                             # Hooks compartidos
│   ├── lib/                               # Configuración, tipos y utilidades
│   │   └── pdf/
│   ├── store/                             # Estado de autenticación/datos legado
│   └── utils/
│       └── supabase/                      # Clientes browser y server
├── supabase/
│   ├── schema.sql                         # Esquema base
│   └── migrations/                        # Cambios incrementales de base de datos
├── public/
│   ├── icons/
│   ├── images/
│   ├── manifest.json                      # Metadatos de instalación PWA
│   └── sw.js                              # Caché limitado a recursos estáticos
├── .env.example
├── DEVELOPER.md
├── USER_GUIDE.md
├── NexoCorp_Manual_Usuario_y_Desarrollador.docx
├── package.json
└── README.md
```

## Requisitos previos

- Node.js **18.17 o superior** y npm.
- Un proyecto Supabase con Auth y PostgreSQL habilitados.
- Una clave de Google AI Studio si se utilizará el escáner de facturas.
- Acceso al SQL Editor de Supabase para instalar el esquema y las migraciones.

## Instalación local

```bash
git clone https://github.com/gpsanchezr/NexoCorp-ERP.git
cd NexoCorp-ERP
npm install
```

Crea `.env.local` a partir de `.env.example` y sustituye los placeholders por credenciales de tus propios proyectos. En PowerShell:

```powershell
Copy-Item .env.example .env.local
```

En macOS/Linux:

```bash
cp .env.example .env.local
```

Después de configurar Supabase y aplicar el esquema:

```bash
npm run dev
```

Abre `http://localhost:3000`. Las funciones de datos requieren Supabase; no hay un modo local con datos simulados como alternativa.

## Variables de entorno

La tabla refleja los nombres usados por `.env.example` y el código. Los valores siguientes son **placeholders**; no copies credenciales reales a este README.

| Variable | Exposición | Requerida | Uso |
|---|---|---:|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Pública | Sí | URL del proyecto Supabase. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Pública | Sí | Clave publishable para clientes web. El código también acepta `NEXT_PUBLIC_SUPABASE_ANON_KEY` como alternativa. |
| `SUPABASE_SERVICE_ROLE_KEY` | **Solo servidor, secreta** | Para administración del equipo | Invitar usuarios y ejecutar operaciones privilegiadas. Nunca uses el prefijo `NEXT_PUBLIC_`. |
| `GEMINI_API_KEY` | **Solo servidor, secreta** | Para escanear facturas | Autentica las solicitudes a Google Gemini. |
| `GEMINI_MODEL` | Solo servidor | No | Sobrescribe el modelo Gemini configurado por defecto; verifica cuál está disponible en Google AI Studio. |
| `NEXT_PUBLIC_DEFAULT_WHATSAPP_COUNTRY_CODE` | Pública | No | Código de país predeterminado para enlaces de WhatsApp; el valor por defecto del proyecto es `57`. |

Ejemplo seguro para crear `.env.local`:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY
SUPABASE_SERVICE_ROLE_KEY=YOUR_SERVER_ONLY_SECRET
GEMINI_API_KEY=YOUR_GEMINI_API_KEY
GEMINI_MODEL=
NEXT_PUBLIC_DEFAULT_WHATSAPP_COUNTRY_CODE=57
```

**No subas `.env.local`, claves service-role, claves de Gemini ni archivos con datos reales de clientes.** `.env.local` y `.env` están excluidos por `.gitignore`; los archivos de Excel/CSV con datos de negocio también deben mantenerse fuera del repositorio. Antes de publicar una plantilla, sustituye valores específicos del proyecto por placeholders.

## Supabase: esquema y migraciones

En un proyecto de desarrollo o staging, ejecuta en SQL Editor **en este orden**:

1. `supabase/schema.sql` — esquema base y políticas RLS.
2. `supabase/migrations/20260918_master_import_schema.sql` — estructuras para importación maestra, productos, catálogo y Storage.
3. `supabase/migrations/20260919_fix_role_constraint.sql` — habilita el rol `admin`.
4. `supabase/migrations/20260920_consolidate_schema.sql` — compatibilidad entre columnas históricas y actuales de productos, compras y gastos.
5. `supabase/migrations/20260920_user_avatar.sql` — almacenamiento de avatar.
6. `supabase/migrations/20260921_atomic_sale_transaction.sql` — RPC transaccional de ventas.
7. `supabase/migrations/20260922_business_membership_security.sql` — bootstrap de negocio, seguridad de perfiles y gestión del equipo.
8. `supabase/migrations/20260923_customer_full_name_alignment.sql` — armoniza las columnas históricas de clientes con `full_name`, `city` y `category`.

Antes de ejecutar sobre una base existente, realiza respaldo y compara su estructura y datos con los SQL. La migración `20260922` detiene su ejecución si encuentra perfiles sin negocio, roles/estados inválidos, negocios sin propietario activo, `slug` duplicados o correos duplicados.

> **Importante: datos de clientes y ventas importadas.** La migración de clientes renombra `name` a `full_name` solo si `full_name` no existe y añade `city`/`category`; no borra columnas heredadas ni modifica nombres almacenados. Si `full_name` contiene un código (`CLI-001`), corrígelo únicamente con una tabla de correspondencias verificada. El importador de ventas requiere un `customer_id` UUID; un código externo no crea por sí solo la relación con `public.customers`.

La clave `SUPABASE_SERVICE_ROLE_KEY` debe configurarse como secreto del entorno de servidor para activar la gestión de usuarios. También configura el proveedor de correo y las URLs de redirección de Supabase Auth para probar invitaciones.

## Comandos disponibles

| Comando | Descripción |
|---|---|
| `npm run dev` | Inicia Next.js en desarrollo. |
| `npm run build` | Genera el build de producción. |
| `npm run start` | Sirve localmente el build generado. |
| `npm run lint` | Ejecuta `next lint`. |
| `npx tsc --noEmit` | Comprueba los tipos TypeScript sin emitir archivos. |

No existe actualmente un script `npm test`; valida las integraciones con una instancia Supabase de prueba antes del despliegue.

## Pruebas funcionales

Realiza estas comprobaciones en desarrollo o staging con cuentas y datos de prueba:

1. **Clientes y venta:** confirma que `/app/clientes` muestra el `full_name` esperado. Registra una Venta Rápida con nombre, teléfono o correo; verifica el nombre en `/app/ventas`, en el CSV descargado y en el recibo/PDF.
2. **Estados de cliente en ventas:** una venta asociada debe mostrar el nombre de `customers.full_name`; sin `customer_id` debe mostrar **Consumidor final**; con un ID sin relación/nombre debe mostrar **Cliente no encontrado**. Si aparece un código como `CLI-001`, revisa el dato almacenado y corrígelo solo con una fuente confiable.
3. **Fiados:** crea una deuda con un cliente nuevo y otra con un teléfono ya registrado; comprueba que la lista presenta el nombre completo y que el negocio asociado es el activo.
4. **Imágenes:** como `owner`, descarga la plantilla en Inventario, crea el ZIP descrito en la guía de usuario y procesa varias filas. Verifica el resumen, las miniaturas del inventario y la vista previa del catálogo. Prueba también una fila con archivo faltante para comprobar que el resto del lote continúa.
5. **Aislamiento:** repite las consultas y cargas con dos negocios de prueba; cada usuario debe ver y modificar solo productos y clientes de su propio `business_id`.

El recibo PDF se genera desde la pantalla que aparece después de registrar la venta. El historial de ventas permite consultar la tabla y exportar CSV; no vuelve a consultar Supabase para regenerar un recibo histórico.

## Seguridad y roles

- **Aislamiento multiempresa:** las filas de negocio se asocian a `business_id`; las políticas RLS de PostgreSQL limitan el acceso al negocio del perfil autenticado.
- **Autenticación:** Supabase Auth administra registro, inicio de sesión y recuperación. El trigger de registro crea el negocio y el perfil inicial `owner`.
- **Roles de aplicación:** `owner` (propietario), `admin` (administrador) y `cashier` (cajero). La navegación adapta las opciones al rol.
- **Gestión de equipo:** las API Routes comprueban sesión y perfil `owner` en servidor. La clave service-role se mantiene solo en el servidor; la base de datos restringe las columnas de perfil editables y protege al último propietario activo.
- **Defensa en profundidad:** ocultar una opción en la interfaz no sustituye las validaciones del servidor ni las políticas RLS.

Prueba los flujos de invitación, confirmación de correo, cambio de rol, último propietario y aislamiento entre dos negocios en staging. No uses cuentas ni datos de producción para estas verificaciones.

## Alcance actual y roadmap

### Implementado

- Operación web adaptable y PWA instalable.
- Venta rápida transaccional y actualización de inventario.
- Captura asistida de facturas con Gemini Vision.
- Inventario con carga individual/masiva de imágenes, clientes, fiados, dashboard y Caja/DIAN.
- Relación de clientes de ventas con `full_name`, exportación CSV y recibos PDF.
- Importación maestra de Excel y recibos PDF.
- Administración de miembros por propietario y roles básicos.

### Próximas mejoras

- Sincronización offline avanzada con almacenamiento local y cola de sincronización.
- Reportes PDF firmados y opciones de exportación ampliadas.
- Analítica financiera extendida y herramientas de apoyo con IA.
- Aplicación nativa para Android/iOS, si el producto lo requiere.
- Catálogo público por negocio con selección explícita de productos y campos que se pueden exponer sin sesión.

No se debe interpretar el indicador DIAN como asesoría tributaria. La disponibilidad del escáner depende del modelo habilitado por Google y de los límites de la cuenta.

## Documentación complementaria

- [Manual del Usuario](./USER_GUIDE.md)
- [Manual del Desarrollador](./DEVELOPER.md)
- [Manual integral en Word](./NexoCorp_Manual_Usuario_y_Desarrollador.docx) — versión anterior; pendiente de sincronizar con las funciones recientes de imágenes y clientes.

## Autoría y contribución

NexoCorp ERP es obra de **Giseella Patricia Sanchez Rico (2026)**. Todos los derechos reservados conforme a la [licencia propietaria](./LICENSE). El proyecto está disponible para revisión académica y demostración de portafolio no comercial; no se autoriza su modificación, redistribución ni explotación comercial sin consentimiento previo y por escrito. Para solicitar licenciamiento comercial, contacta directamente a la autora y obtén su autorización antes de cualquier uso.

Repositorio del proyecto: [gpsanchezr/NexoCorp-ERP](https://github.com/gpsanchezr/NexoCorp-ERP). Las contribuciones externas requieren autorización expresa y no se entienden aceptadas bajo una licencia distinta. No adjuntes credenciales, bases exportadas ni archivos con información personal o comercial.
