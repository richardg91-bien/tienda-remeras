# Contrato API del Worker (Copilot)

Base URL: `VITE_BACKEND_URL`. JSON usa UTF-8. Salvo archivos, las respuestas son JSON. El access token es un JWT Bearer enviado en `Authorization`; el refresh token se conserva en cookie HTTP-only `refreshToken`.

## Rutas implementadas

| Método y ruta | Auth | Entrada | Respuesta exitosa |
| --- | --- | --- | --- |
| `GET /health` | No | — | `{ ok, runtime, persistence }` |
| `POST /api/auth/register` | No | `{ firstName, lastName, email, password, phone? }` | `201 { message, accessToken, user }`; agrega cookie refresh |
| `POST /api/auth/login` | No | `{ email, password }` | `{ message, accessToken, user }`; agrega cookie refresh |
| `POST /api/auth/refresh` | Cookie + `Origin` autorizado | Cookie `refreshToken`; `Origin` debe coincidir con `FRONTEND_ORIGINS` | `{ accessToken }`; rota cookie; sin origen permitido responde `403` |
| `POST /api/auth/logout` | Bearer | — | `{ message }`; revoca refresh cookie |
| `GET /api/auth/me` | Bearer | — | `{ user }` |
| `GET /api/users/profile` | Bearer | — | `{ user }` |
| `PUT /api/users/profile` | Bearer | `{ firstName?, lastName?, phone?, bio?, address?, preferences? }` | `{ message, user }`; nunca devuelve hashes |
| `PUT /api/users/change-password` | Bearer | `{ currentPassword, newPassword }` | `{ message }`; revoca refresh token |
| `GET /api/users/avatar` | Bearer | — | `{ avatar_url, expiresIn }`; URL firmada o cadena vacía |
| `POST /api/users/avatar` | Bearer | Multipart `avatar` (PNG/JPEG/WebP/SVG, máximo 5 MiB) | `201 { message, avatar_url, expiresIn }`; reemplaza el objeto anterior |
| `DELETE /api/users/avatar` | Bearer | — | `{ message, avatar_url: "" }`; elimina R2 propio |
| `GET /api/users/orders` | Bearer | Query opcional `page`, `limit` | `{ orders, page, limit }`; solo pedidos propios |
| `GET /api/orders?page=1&limit=20` | Bearer | Query paginada | `{ orders, page, limit }`; solo pedidos propios |
| `POST /api/orders` | Bearer | `{ items: [{ id?, product_id?, name?, price?, quantity, selectedSize }], shippingAddress? }` | `201 { message, order }`; precio y talle se contrastan con catálogo D1 |
| `GET /api/orders/:id` | Bearer | UUID | `{ order: { ..., history, payment } }`; ajeno/no existente: 404 |
| `PUT /api/orders/:id/status` | Bearer | `{ status, reason? }` | `{ message, order }`; dueño solo puede cancelar pendiente; admin según transición válida |
| `POST /api/payments/create_preference` | Opcional Bearer | `{ orderId }` o `{ cart, shippingAddress?, guestEmail? }` | `201 { preferenceId, paymentId, orderId, init_point, sandbox_url, simulation: true }`; solo flujo simulado |
| `GET /api/payments/sandbox/:id?token=...` | Token de checkout temporal | — | Página HTML local para elegir aprobado/rechazado/cancelado; no cobra |
| `POST /api/payments/:id/simulate` | Bearer propietario/admin; para invitado token de checkout | JSON `{ status }` o formulario `{ token, status }` | `{ payment }`; estados `approved`, `rejected`, `cancelled` |
| `GET /api/payments/:id` | Bearer | UUID | `{ payment }` propio, sin hash del token |
| `GET /api/payments/order/:id` | Bearer | UUID de orden | `{ payment }` propio o `null` |
| `GET /api/products/models` | No | — | `{ models: Model[] }` |
| `GET /api/products/models/:id` | No | — | `{ model: Model }` |
| `GET /api/projects` | Bearer | — | `{ projects: Project[] }` propios, por última edición |
| `POST /api/projects` | Bearer | `{ name?, productRef?, productCategory?, variant?, canvas?, previewUrl?, production?, draftId? }` | `201 { project }` |
| `GET /api/projects/:id` | Bearer | — | `{ project }` propio; otro dueño da 404 |
| `PUT /api/projects/:id` | Bearer | Igual al alta | `{ project }` |
| `DELETE /api/projects/:id` | Bearer | — | `{ deleted: true }` |
| `POST /api/private-assets` | Bearer | Multipart `image` y `projectId` UUID | `201 { asset: { path, name, mimeType, bytes, url, expiresIn } }` |
| `GET /api/private-assets?projectId=:uuid` | Bearer | Query `projectId` | `{ assets: Asset[] }` propios |
| `GET /api/private-assets/file?path=:key` | Bearer | Query `path` | `{ url, expiresIn }` URL firmada por 5 minutos |
| `GET /api/private-assets/file?path=:key&expires=:unix&sig=:hmac` | URL firmada | Query firmada | Bytes privados desde R2; no devuelve JSON |
| `GET /api/assets/categories` | No | — | `{ categories: [{ value, label, count, subcategories }] }` público |
| `GET /api/assets?page=1&limit=24&category=...&subcategory=...&license=...&search=...&tags=a,b` | No (públicos); Bearer con `scope=mine` | Query de filtros/paginación | `{ assets: Asset[], pagination: { page, limit, total, pages } }`; muestra assets privados propios con `scope=mine` |
| `POST /api/assets` | Bearer | Multipart `image`, `name?`, `category?`, `subcategory?`, `license?`, `tags?`, `formats?`, `metadata?`, `isPublic?` | `201 { message, asset }`; privado por defecto |
| `GET /api/assets/:id` | Opcional | ID UUID | `{ asset }`; público o del dueño/admin |
| `PUT /api/assets/:id` | Bearer; dueño/admin | `{ name?, category?, subcategory?, license?, tags?, metadata?, isPublic? }` | `{ message, asset }`; publicar requiere admin |
| `DELETE /api/assets/:id` | Bearer; dueño/admin | ID UUID | `{ message }` y elimina D1/R2 |
| `GET /api/designs?page=1&limit=12&category=...&tags=a,b` | No | Query de filtros/paginación | `{ designs: Design[], pagination }`; solo público aprobado |
| `GET /api/designs/mine?page=1&limit=12` | Bearer | Query de paginación | `{ designs: Design[], pagination }` propios |
| `POST /api/designs` | Bearer | Multipart `image`, `title?`, `description?`, `tags?`, `category?`, `isPublic?`, `projectId?`, `productRef?`, `designData?` JSON | `201 { message, design }`; estado inicial `pending` |
| `GET /api/designs/:id` | Opcional | ID UUID | `{ design }`; público aprobado o propio |
| `PUT /api/designs/:id` | Bearer; dueño/admin | `{ title?, description?, tags?, category?, isPublic?, status? }` | `{ message, design }`; `status` solo admin |
| `DELETE /api/designs/:id` | Bearer; dueño/admin | ID UUID | `{ message }` y elimina D1/R2 |
| `POST /api/designs/:id/like` | No | ID UUID | `{ likes }`; solo público aprobado |

`Model` devuelve `id`, `category`, `name`, `variant_schema`, `print_surfaces` y `production_template`. `Project` usa `product_ref`, `product_category`, `preview_url`, `created_at`, `updated_at` y los objetos JSON `variant`, `canvas`, `production`.

## Validación y errores

Errores JSON: `{ "message": "...", "code": "..." }`. Códigos HTTP usados: `400` entrada/JSON inválido, `401` sesión o credenciales, `403` operación no autorizada, `404` ruta/recurso no disponible (también oculta recursos ajenos), `409` conflicto o estado final, `413` cuerpo/imagen grande, `415` imagen no soportada, `422` validación, `429` límite de intentos, `500` error inesperado, `503` secretos de autenticación o simulación no configurados. Códigos de máquina concretos aparecen en `code`; clientes deben guiarse primero por HTTP.

Las claves y el dueño nunca se aceptan del cuerpo: dueño viene del JWT validado. Proyectos rechazan imágenes `data:` y exigen que cada `privateAssetPath` esté en R2 bajo `<usuario>/<proyecto>/...`. R2 no se expone públicamente.

Assets se cargan como privados por defecto. La galería pública solo incluye filas `is_public=1`; cada `url`/`image_url` que devuelve el Worker es un enlace HMAC temporal de cinco minutos al bucket privado, no una URL pública de R2. La publicación de assets requiere admin. Los diseños nuevos empiezan `pending`; el admin puede aprobarlos con `PUT /api/designs/:id` y `{ "status": "approved" }`.

Las imágenes de assets y diseños deben ser PNG, JPEG, WebP o SVG, con firma de contenido compatible y tamaño máximo de 8 MiB. Se rechazan data URIs en JSON. Los keys son generados por el Worker y no se aceptan keys ni propietarios del cliente. Assets privados se listan con `scope=mine`; `GET /api/assets/:id` oculta assets ajenos con 404. Un `projectId` enviado al crear un diseño se verifica contra el usuario; si `designData` referencia `privateAssetPath`, debe pertenecer a ese proyecto.

Las órdenes validan IDs, precios y talles contra `store_products` en D1; no usan precios del cliente. El envío es gratis desde ARS 30.000 y ARS 1.500 por debajo de ese subtotal, siguiendo el cálculo existente. El titular puede cancelar una orden pendiente; los demás cambios requieren rol `admin` y una transición permitida. El historial se escribe en `order_status_events`.

`PAYMENT_SIMULATION=true` debe activarse solo en configuración local/de pruebas para habilitar el checkout simulado. La simulación no importa ni invoca el SDK de Mercado Pago, no requiere credenciales, y persiste únicamente pagos con proveedor `simulation`. La configuración de ejemplo de producción omite la opción y el endpoint devuelve `503`. Cada link de checkout es una credencial temporal aleatoria; solo su hash se guarda en D1. No hay webhook de pasarela real.

Avatares usan R2 privado bajo `avatars/<userId>/...`, máximo 5 MiB, y solo URLs Worker firmadas por cinco minutos. Reemplazar o eliminar el avatar borra el objeto R2 anterior. Perfil devuelve preferencias JSON validadas; el endpoint de contraseña requiere contraseña actual, guarda PBKDF2 y revoca refresh.

Access tokens duran 15 minutos. Logout y cambio de contraseña incrementan `auth_version`, invalidando de inmediato los access y refresh tokens previos; la migración aditiva `0005_auth_session_revocation.sql` inicializa esa versión. El primer despliegue con esta migración obliga a iniciar sesión nuevamente. Login/registro comparten límite por IP de 10 intentos cada 15 minutos por defecto; likes anónimos tienen un límite aparte de 30 por IP cada 15 minutos. Como Vercel reenvía estas llamadas server-side, verificar en Preview qué IP ve el Worker: el proxy puede hacer que varias personas compartan el mismo contador por IP. El Worker emite eventos estructurados para autenticación, autorización denegada y límites excedidos sin registrar cuerpos, credenciales o tokens; la retención depende de Observability y no es una auditoría durable. Todas las respuestas del Worker llevan `Cache-Control: private, no-store` y encabezados defensivos; HSTS solo se agrega bajo HTTPS.

## Brechas frente al backend anterior

`/api/users/account` (eliminación de cuenta) sigue sin implementación. Los pagos disponibles son exclusivamente una simulación local y no ejecutan cobros.

El registro crea usuarios en D1; no existe importación de usuarios existentes. Importar bcrypt/Supabase requiere un proceso separado para verificar hash, política de primer acceso, duplicados y reconciliación de IDs. No se ejecutó migración de usuarios o datos de producción.
