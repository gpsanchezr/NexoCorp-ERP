# NexoCorp — Manual del Usuario

Guía para el dueño del negocio y para quien atiende el mostrador. Todo lo que describe este manual funciona de verdad hoy — no es una demostración.

## 1. Primeros pasos

1. Entra a la página de NexoCorp y toca **"Prueba gratis"** o **"Registrarse"**.
2. Completa tu nombre, el de tu negocio y elige el sector (farmacia, restaurante, ferretería, peluquería, y más de 20 opciones).
3. Entras directo al Modo Mostrador — ya puedes vender.

¿Ya tienes cuenta? Entra por **Iniciar sesión**. Si olvidaste tu contraseña, usa el enlace "¿Olvidaste tu contraseña?" en esa misma pantalla.

## 2. El Modo Mostrador

Cuatro botones grandes, pensados para usarse sin capacitación:

- 🟢 **Vender Rápido** — cobrar una venta
- 🔵 **Escanear Factura** — registrar una compra a proveedor con una foto
- 🟠 **Ver Stock** — tu inventario y sus alertas
- 🟣 **Ver Caja & DIAN** — solo lo ve el dueño/administrador

## 3. Cómo hacer una venta

1. Toca **Vender Rápido**.
2. Busca cada producto y toca **Agregar**. El precio y el stock disponible que ves son los reales de tu inventario.
3. Si el cliente paga en efectivo, escribe cuánto te dio en **"Monto recibido"** — el cambio a devolver se calcula solo.
4. Si necesitas dar un descuento, elige si es en porcentaje o en pesos.
5. Toca **Continuar**.
6. Los datos del cliente (nombre, cédula, teléfono, correo) son opcionales — solo los necesitas si va a recibir el recibo por WhatsApp/correo, o si es una venta fiada.
7. Toca **Finalizar Venta**. Tu inventario ya descontó las cantidades vendidas, y la venta ya quedó en el Dashboard.

En la pantalla del recibo puedes **descargar el PDF**, **enviarlo por WhatsApp** (se abre WhatsApp con un mensaje ya escrito — adjunta el PDF descargado tú mismo) o **por correo**.

## 4. Escanear una factura de proveedor

1. Toca **Escanear Factura**.
2. Sube o toma la foto de la factura.
3. Espera unos segundos — la IA lee proveedor, productos, cantidades y precios.
4. **Revisa y corrige** lo que haga falta antes de confirmar (nombres, cantidades, precios son editables).
5. Toca **Confirmar y Agregar** — tu inventario sube esas cantidades, y queda registrada la compra.

Si la foto sale borrosa o la IA no detecta nada, puedes cancelar e intentar de nuevo con mejor luz.

## 5. Tu inventario

Desde **Ver Stock** ves todos tus productos, con alertas de:
- **Bajo stock** — llegó a su cantidad mínima.
- **Por vencer** — vence en menos de 30 días.

### Alerta Sanitaria

Si intentas guardar un producto químico/tóxico (como cloro) cuando ya tienes alimentos o medicamentos en el inventario, aparece una alerta roja y no te deja guardarlo — para evitar contaminación cruzada. Guarda los productos de aseo en un lugar aparte y podrás registrarlos sin problema.

### Agregar un producto nuevo

Escribe el costo y NexoCorp te sugiere un precio de venta según lo típico de tu sector — puedes usarlo o poner el tuyo. Si subes una foto, se muestra en tu Catálogo Público.

### Cargar imágenes en lote (solo dueño)

En **Inventario**, descarga la plantilla `manifest.csv` desde **Cargar imágenes en lote**. Completa `filename` y una columna `sku` o `name`; si usas `sku`, se buscará por SKU, y si lo dejas vacío se buscará por nombre exacto. Agrega ese manifiesto en la raíz de un ZIP junto con las imágenes que referencia y selecciona el ZIP. Se aceptan JPG, PNG y WebP de hasta 5 MB cada una; el lote admite hasta 100 MB descomprimidos. Al terminar, la pantalla muestra cuántos productos se actualizaron y los errores por fila. La operación respeta el negocio activo y solo aparece para el dueño.

## 6. El cuaderno de fiados

Desde **Fiados**:
- **Nueva deuda** — anota cuánto te debe un cliente y para cuándo.
- Cada deuda pendiente tiene un botón de WhatsApp para enviar un recordatorio con un toque.
- Cuando te paguen, toca **Pagado**.

## 7. El Dashboard (dueño/administrador)

Desde un computador, el Dashboard muestra:
- Ventas y compras del mes, Utilidad Neta (ya con tus gastos fijos restados).
- Gráfico de Ingresos vs Gastos mes a mes.
- Alertas de inventario.
- Buscador de facturas — por nombre, cédula o fecha, con el PDF para volver a descargar.

## 8. El Radar Fiscal DIAN

Si tu negocio vende más de 1.400 UVT al año (aprox. $69.700.000 COP), es posible que quedes obligado a presentar Declaración de Renta. El Radar te muestra qué tan cerca estás:

| Color | Qué significa | Qué hacer |
|---|---|---|
| 🟢 Verde | Vas tranquilo | Sigue vendiendo normal |
| 🟡 Amarillo | Pasaste la mitad del tope | Organiza tus facturas |
| 🔴 Rojo | Cerca o superaste el tope | Habla con tu contador |

El Radar es una guía, no reemplaza a tu contador.

## 9. Tu perfil

En **Configuración → Mi perfil**, toca tu foto para cambiarla — se guarda al instante y aparece en el menú de todas tus pantallas.

### Administrar usuarios del negocio (solo dueño)

1. Entra a **Configuración → Equipo del negocio**. Esta sección solo está disponible para el dueño/propietario activo.
2. Escribe el correo de la persona, agrega su nombre si quieres y elige su rol inicial: **Propietario**, **Administrador** o **Cajero**. Toca **Enviar invitación**.
3. La persona recibirá un correo de Supabase para aceptar la invitación y confirmar su dirección. Mientras no lo haga, aparecerá como **Invitación pendiente**. Después de confirmar, aparecerá como **Activo**.
4. Para cambiar un rol, selecciónalo en la fila de esa persona. El cambio se guarda en el servidor; si ocurre un error, la pantalla muestra el motivo.

El negocio debe conservar al menos un propietario activo. Si eres el único propietario activo, no podrás degradar tu propio rol. Los administradores y cajeros no ven los controles de gestión de usuarios. Cada invitación debe usar el correo propio de la persona; no compartas tu contraseña ni una cuenta entre colaboradores.

## 10. Importar tu Excel

Si ya llevas tus cuentas en Excel, en **Configuración → Importación maestra** puedes subir tu archivo completo. NexoCorp reconoce las hojas de Clientes, Inventario, Ventas, Compras, Fiados, Gastos y más, y las carga directo a tu cuenta.

## 11. Roles

| | Dueño | Administrador | Cajero |
|---|---|---|---|
| Vender, escanear facturas, inventario | Sí | Sí | Sí |
| Ver Caja & DIAN | Sí | Sí | No |
| Ver el Dashboard completo | Sí | No | No |
| Configuración del negocio | Sí | No | No |

## 12. Instalar NexoCorp en tu celular (PWA)

NexoCorp no tiene todavía una versión para descargar de Google Play o App Store, pero **sí puedes instalarla como un ícono normal en tu celular**, hoy mismo:

- **Android (Chrome):** abre NexoCorp, toca el menú (⋮) → **"Instalar aplicación"** o **"Agregar a pantalla de inicio"**.
- **iPhone (Safari):** abre NexoCorp, toca el botón de compartir (□↑) → **"Agregar a pantalla de inicio"**.

Queda con ícono propio, abre a pantalla completa, y funciona igual de rápido.

## 13. Preguntas frecuentes

**¿Necesito internet todo el tiempo?**
Sí, para vender y ver tu inventario actualizado necesitas conexión — hoy NexoCorp no guarda ventas sin internet para sincronizarlas después (está en el plan, no implementado todavía). Si se va la señal a mitad de una venta, espera a que vuelva antes de finalizarla.

**¿Puedo cambiar el precio de un producto?**
Sí, desde Ver Stock.

**¿Dónde pido ayuda?**
Contacta a quien te instaló NexoCorp en tu negocio. Ten a la mano el nombre de tu negocio y, si puedes, una captura de pantalla de lo que ves.
