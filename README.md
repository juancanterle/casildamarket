# CasildaMarket

Marketplace de compra y venta entre personas de Casilda y la zona. La plataforma cobra un 5% de comisión por cada venta.

- Página: https://casildamarket.vercel.app (Vercel publica `index.html` en cada push a `main`).
- API: https://casildamarket-api.canterlejuan7.workers.dev (Cloudflare Worker en `worker/`).
- Base de datos: Cloudflare D1 `casildamarket` (usuarios, publicaciones, fotos, compras y favoritos).

## Cómo está organizado
```
index.html            estructura de la página
css/styles.css        estilos
js/
  main.js             punto de entrada: arranca todo
  config.js           dirección de la API y comisión (5%)
  store.js            estado compartido, sesión y llamadas a la API
  utils.js            formato de precios, avisos, animación de números
  catalog.js          categorías e íconos
  calculator.js       etiqueta de precio y tabla de comisiones
  listing.js          grilla de artículos, filtros y quitar publicación
  favorites.js        corazón de favoritos
  auth.js             crear cuenta, ingresar, salir y barra de arriba
  sell.js             publicar un artículo
  buy.js              comprar
  account.js          "Mi cuenta": datos, compras, ventas y publicaciones
  effects.js          cinta de actividad, confeti e inclinación
admin/                panel del dueño (casildamarket.vercel.app/admin)
  index.html          estructura y pantalla de acceso
  admin.css           estilos del panel
  js/main.js          acceso, navegación y carga de datos
  js/views.js         secciones: Resumen, Usuarios, Publicaciones, Operaciones, Informes
  js/chart.js         gráficos
  js/table.js         tablas ordenables y descarga CSV
worker/
  wrangler.jsonc      configuración del Worker y la base D1
  migrations/         tablas de la base de datos
  src/index.js        rutas de la API
  src/auth.js         cuentas, contraseñas y sesiones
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
- Panel del dueño en `/admin`: resumen con gráficos, usuarios, publicaciones (con dar de baja), operaciones e informes por mes y categoría, todo descargable en CSV. Solo entra la cuenta configurada en `ADMIN_EMAIL`; la API rechaza a cualquier otra.

## Falta
- Cobro online con Mercado Pago, con el 5% descontado automáticamente.
- Email de verificación y "olvidé mi contraseña".
- Mensajes, calificaciones y reclamos.
- Términos y condiciones, y política de privacidad.

## Trabajar con la API
```
cd worker
npx wrangler deploy                                  # publica el Worker
npx wrangler d1 migrations apply casildamarket --remote   # aplica cambios de la base
npx wrangler secret put ADMIN_EMAIL                  # email de la cuenta dueña
```
Para probar la página en tu compu: `python3 -m http.server 8000` y abrí http://localhost:8000.
