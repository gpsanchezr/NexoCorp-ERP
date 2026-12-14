# NexoCorp — Manual del Usuario

Guía para el dueño del negocio y para quien atiende el mostrador. Las funciones privadas requieren sesión e Internet. Algunas vistas públicas tienen limitaciones: `/catalogo`, por ejemplo, muestra datos de ejemplo cuando se abre sin sesión.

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
6. Si deseas asociar la venta a un cliente, ingresa su nombre y, opcionalmente, teléfono y correo. No se solicita cédula en este formulario.
7. Toca **Finalizar Venta**. Tu inventario ya descontó las cantidades vendidas, y la venta ya quedó en el Dashboard.

En la pantalla del recibo puedes **descargar el PDF**, abrir WhatsApp con un mensaje preparado o abrir un borrador de correo. Adjunta el PDF descargado antes de enviar el mensaje o el correo; NexoCorp no envía el archivo automáticamente.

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

1. En **Inventario**, abre **Cargar imágenes en lote** y descarga la plantilla `manifest.csv`.
2. Completa `filename` y al menos una columna para identificar el producto: `sku` o `name`. Si `sku` tiene valor, se busca por SKU; si está vacío, se busca por nombre exacto.
3. Coloca `manifest.csv` en la **raíz** del ZIP. Añade las imágenes en las rutas anotadas en `filename`. Ejemplo:

   ```text
   imagenes-productos.zip
   ├── manifest.csv
   └── imagenes/
       ├── producto-sku.jpg
       └── producto-sin-sku.png
   ```

4. Selecciona el `.zip` en la ventana de carga. Se aceptan JPG/JPEG, PNG y WebP: máximo 5 MB por imagen, 1 MB para el manifiesto y 100 MB tanto para el ZIP como para el total descomprimido.
5. Espera el resumen. Una fila inválida (SKU/nombre no encontrado, archivo faltante o formato incorrecto) se reporta sin cancelar las demás.

La carga respeta el negocio activo y el botón solo aparece para el dueño. Las fotos se muestran en Inventario y en la vista previa autenticada del catálogo. La ruta `/catalogo` todavía no publica el catálogo real a visitantes sin sesión.

## 6. El cuaderno de fiados

Desde **Fiados**:
- **Nueva deuda** — anota cuánto te debe un cliente y para cuándo.
- Cada deuda pendiente tiene un botón de WhatsApp para enviar un recordatorio con un toque.
- Cuando te paguen, toca **Pagado**.

## 7. Clientes, historial de ventas y recibos

### Consultar clientes

En **Clientes**, usa el buscador para filtrar por nombre, teléfono, correo, ciudad o categoría. La tarjeta muestra el nombre, las compras asociadas y el saldo pendiente, además de accesos a WhatsApp o correo cuando existen esos datos. Esta pantalla es de consulta; no tiene un formulario propio para crear o editar clientes.

Los nombres se leen de `public.customers.full_name`. Si ves un código como `CLI-001`, el código está guardado en ese campo; pídele al responsable del negocio que lo verifique con la fuente original antes de corregirlo. La aplicación no puede deducir el nombre real a partir del código.

### Consultar y exportar ventas

1. Abre **Ventas** (o la sección Últimas Ventas del Dashboard).
2. Busca por número de recibo o fecha.
3. Revisa la columna **Cliente**. Una venta asociada muestra el `full_name` del registro relacionado. Si no tiene `customer_id`, muestra **Consumidor final**; si tiene ID pero no se encuentra el cliente, muestra **Cliente no encontrado**.
4. Pulsa el botón de descarga para guardar el archivo CSV. El CSV usa el mismo nombre de cliente que la tabla y escapa correctamente comas y comillas. Al filtrar, se exportan las ventas que coinciden con el filtro.

La tabla de la vista muestra hasta 12 ventas. El recibo/PDF se ofrece al terminar una Venta Rápida; la tabla histórica no vuelve a generar recibos antiguos.

### Enviar el recibo

Después de finalizar una venta, revisa el nombre y los datos de contacto en pantalla y descarga el PDF. Los botones de WhatsApp y correo preparan un mensaje con el número de recibo y el total; adjunta el PDF manualmente antes de enviarlo. Si el recibo muestra **Consumidor final**, revisa que hayas asociado un cliente al registrar la venta.

## 8. El Dashboard (dueño/administrador)

Desde un computador, el Dashboard muestra:
- Ventas y compras del mes, Utilidad Neta (ya con tus gastos fijos restados).
- Gráfico de Ingresos vs Gastos mes a mes.
- Alertas de inventario.
- Las ventas recientes con búsqueda por número de recibo o fecha y descarga CSV. El PDF se descarga desde la pantalla que aparece justo después de registrar una venta; el historial no permite volver a descargar recibos antiguos.

## 9. El Radar Fiscal DIAN

Si tu negocio vende más de 1.400 UVT al año (aprox. $69.700.000 COP), es posible que quedes obligado a presentar Declaración de Renta. El Radar te muestra qué tan cerca estás:

| Color | Qué significa | Qué hacer |
|---|---|---|
| 🟢 Verde | Vas tranquilo | Sigue vendiendo normal |
| 🟡 Amarillo | Pasaste la mitad del tope | Organiza tus facturas |
| 🔴 Rojo | Cerca o superaste el tope | Habla con tu contador |

El Radar es una guía, no reemplaza a tu contador.

## 10. Tu perfil

En **Configuración → Mi perfil**, toca tu foto para cambiarla — se guarda al instante y aparece en el menú de todas tus pantallas.

### Administrar usuarios del negocio (solo dueño)

1. Entra a **Configuración → Equipo del negocio**. Esta sección solo está disponible para el dueño/propietario activo.
2. Escribe el correo de la persona, agrega su nombre si quieres y elige su rol inicial: **Propietario**, **Administrador** o **Cajero**. Toca **Enviar invitación**.
3. La persona recibirá un correo de Supabase para aceptar la invitación y confirmar su dirección. Mientras no lo haga, aparecerá como **Invitación pendiente**. Después de confirmar, aparecerá como **Activo**.
4. Para cambiar un rol, selecciónalo en la fila de esa persona. El cambio se guarda en el servidor; si ocurre un error, la pantalla muestra el motivo.

El negocio debe conservar al menos un propietario activo. Si eres el único propietario activo, no podrás degradar tu propio rol. Los administradores y cajeros no ven los controles de gestión de usuarios. Cada invitación debe usar el correo propio de la persona; no compartas tu contraseña ni una cuenta entre colaboradores.

## 11. Importar tu Excel

Si ya llevas tus cuentas en Excel, en **Configuración → Importación maestra** puedes subir tu archivo completo. NexoCorp reconoce las hojas de Clientes, Inventario, Ventas, Compras, Fiados, Gastos y más, y las carga directo a tu cuenta.

## 12. Roles

| | Dueño | Administrador | Cajero |
|---|---|---|---|
| Vender, escanear facturas, inventario | Sí | Sí | Sí |
| Ver Caja & DIAN | Sí | Sí | No |
| Ver el Dashboard completo | Sí | No | No |
| Configuración del negocio | Sí | No | No |

## 13. Instalar NexoCorp en tu celular (PWA)

NexoCorp no tiene todavía una versión para descargar de Google Play o App Store, pero **sí puedes instalarla como un ícono normal en tu celular**, hoy mismo:

- **Android (Chrome):** abre NexoCorp, toca el menú (⋮) → **"Instalar aplicación"** o **"Agregar a pantalla de inicio"**.
- **iPhone (Safari):** abre NexoCorp, toca el botón de compartir (□↑) → **"Agregar a pantalla de inicio"**.

Queda con ícono propio, abre a pantalla completa, y funciona igual de rápido.

## 14. Preguntas frecuentes

**¿Necesito internet todo el tiempo?**
Sí, para vender y ver tu inventario actualizado necesitas conexión — hoy NexoCorp no guarda ventas sin internet para sincronizarlas después (está en el plan, no implementado todavía). Si se va la señal a mitad de una venta, espera a que vuelva antes de finalizarla.

**¿Puedo cambiar el precio de un producto?**
Sí, desde Ver Stock.

**¿Dónde pido ayuda?**
Contacta a quien te instaló NexoCorp en tu negocio. Ten a la mano el nombre de tu negocio y, si puedes, una captura de pantalla de lo que ves.
