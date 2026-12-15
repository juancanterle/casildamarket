# CasildaMarket

Marketplace de compra y venta entre personas de Casilda y la zona. Hoy el pago se arregla entre las personas y no se cobra comisión; cuando se conecte Mercado Pago, la plataforma va a cobrar un 5% en las ventas pagadas por la página.

- Página: https://casildamarket.vercel.app (Vercel publica `index.html` en cada push a `main`).
- API: https://casildamarket-api.canterlejuan7.workers.dev (Cloudflare Worker en `worker/`).
- Base de datos: Cloudflare D1 `casildamarket` (usuarios, publicaciones, fotos, compras y favoritos).

## Cómo está organizado
```
index.html            estructura de la página
css/styles.css        estilos
css/legal.css         estilos de Términos y Privacidad
terminos/index.html   Términos y condiciones (casildamarket.vercel.app/terminos)
privacidad/index.html Política de privacidad (casildamarket.vercel.app/privacidad)
js/
  main.js             punto de entrada: arranca todo
  config.js           dirección de la API, comisión (5%) y versión de los Términos
  store.js            estado compartido, sesión y llamadas a la API
  utils.js            formato de precios, avisos, animación de números
  catalog.js          categorías e íconos
  calculator.js       etiqueta de precio y tabla de comisiones
  listing.js          grilla de artículos, filtros y quitar publicación
  favorites.js        corazón de favoritos
  auth.js             crear cuenta, ingresar, salir, olvidé mi contraseña y links de email
  terms.js            aviso para aceptar los Términos al entrar
  report.js           denunciar una publicación y formulario de contacto
  sell.js             publicar un artículo
  buy.js              comprar
  account.js          "Mi cuenta": datos, compras, ventas y publicaciones
  effects.js          cinta de actividad, confeti e inclinación
admin/                panel del dueño (casildamarket.vercel.app/admin)
  index.html          estructura y pantalla de acceso
  admin.css           estilos del panel
  js/main.js          acceso, navegación y carga de datos
  js/views.js         secciones: Resumen, Denuncias, Usuarios, Publicaciones, Operaciones, Informes
  js/chart.js         gráficos
  js/table.js         tablas ordenables y descarga CSV
worker/
  wrangler.jsonc      configuración del Worker y la base D1
  migrations/         tablas de la base de datos
  src/index.js        rutas de la API
  src/auth.js         cuentas, contraseñas, sesiones, links por email, términos y baja
  src/mail.js         envío de emails (Cloudflare Email Service)
  src/reports.js      denuncias y formulario de contacto
  src/items.js        publicaciones y fotos
  src/orders.js       compras
  src/favorites.js    favoritos
  src/stats.js        actividad pública (cinta de la página)
  src/admin.js        datos del panel del dueño (solo ADMIN_EMAIL)
  src/http.js         errores, CORS y respuestas
  src/validate.js     validación de datos
  src/config.js       constantes
```
Los archivos de `js/` son módulos de JavaScript, así que la página necesita un servidor: abrir `index.html` con doble clic no funciona.

## Qué funciona
- Cuentas reales: registro e ingreso, con la contraseña guardada como hash (PBKDF2) y sesiones de 30 días.
- Publicar con foto, buscar, filtrar, favoritos y quitar publicaciones.
- Comprar: el artículo queda reservado y comprador y vendedor ven el contacto del otro en "Mi cuenta". El comprador confirma la entrega y cualquiera de los dos puede cancelar.
- "Mi cuenta" para cada usuario: datos (editar nombre y teléfono, cambiar contraseña), compras, ventas y publicaciones.
- Panel del dueño en `/admin`: resumen con gráficos, denuncias y consultas, usuarios (con link para cambiar la contraseña), publicaciones (con dar de baja), operaciones e informes por mes y categoría, todo descargable en CSV. Solo entra la cuenta configurada en `ADMIN_EMAIL`; la API rechaza a cualquier otra.
- Términos y condiciones y Política de privacidad. Al entrar por primera vez hay que aceptarlos; la aceptación queda guardada en el navegador y, si hay cuenta, en la base (versión y fecha). Para publicar una versión nueva, cambiá la fecha en el texto y `TERMS_VERSION` en `js/config.js` y `worker/src/config.js`: a todos les vuelve a aparecer el aviso.
- Denunciar publicaciones y formulario de contacto (llegan al panel).
- Eliminar la cuenta desde "Mi cuenta" (borra nombre, email y teléfono).
- "Olvidé mi contraseña" y confirmación del email: programados, se activan cuando estén los emails (ver abajo). Mientras tanto, desde el panel se genera un link para mandar por WhatsApp.

## Falta
- Cobro online con Mercado Pago, con el 5% descontado automáticamente.
- Activar los emails (ver abajo).
- Mensajes, calificaciones y avisos por email.

## Trabajar con la API
```
cd worker
npx wrangler deploy                                  # publica el Worker
npx wrangler d1 migrations apply casildamarket --remote   # aplica cambios de la base
npx wrangler secret put ADMIN_EMAIL                  # email de la cuenta dueña
```
Para probar la página en tu compu: `python3 -m http.server 8000` y abrí http://localhost:8000.

## Activar los emails
"Olvidé mi contraseña" y "confirmá tu email" usan Cloudflare Email Service. Para que manden a cualquier dirección hace falta:
1. Plan **Workers Paid** en Cloudflare (USD 5 por mes).
2. Un **dominio propio** (por ejemplo casildamarket.com.ar) con el DNS en Cloudflare.
3. En el panel de Cloudflare: Compute → Email Service → Email Sending → Onboard Domain, y elegir el dominio.
4. En `worker/wrangler.jsonc`, poner en `MAIL_FROM` una dirección de ese dominio (por ejemplo `no-responder@casildamarket.com.ar`) y publicar con `npx wrangler deploy`.

Mientras `MAIL_FROM` esté vacío, la página avisa que todavía no puede mandar emails y ofrece el formulario de contacto.
