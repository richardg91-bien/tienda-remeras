# Proxy local Vercel → Cloudflare Worker

El frontend usa rutas relativas (`/api/...` y `/health`) cuando `VITE_BACKEND_URL` no está definida. `vercel.mjs` lee `CLOUDFLARE_WORKER_HOST` durante la configuración de Vercel y crea los rewrites al Worker antes del fallback SPA. El hostname es obligatorio: la configuración falla si no está definido o si incluye esquema, puerto o ruta. No se debe sustituir por un dominio supuesto.

Cuando se conozca el hostname real, agregar `CLOUDFLARE_WORKER_HOST` a los entornos Production y Preview necesarios del proyecto Vercel. Su valor debe ser solo el host Cloudflare asignado al Worker, por ejemplo con el formato `nombre.subdominio.workers.dev`, sin `https://` ni `/`. Este repositorio no configura el dashboard de Vercel.

Para el frontend local, configurar `VITE_BACKEND_URL=http://127.0.0.1:8787` en `.env.local` mientras se ejecuta Wrangler local. En Vercel, dejar `VITE_BACKEND_URL` sin definir para que las llamadas sean same-origin. No almacenar secretos en ninguna de estas variables.

Los rewrites cubren `/api/:path*` y `/health`; el rewrite SPA permanece al final. Las respuestas `/api/*` usan `Cache-Control: private, no-store`, y `/health`, `no-store`. El Worker sigue siendo responsable de emitir la cookie `HttpOnly`, `Secure`, `SameSite=Lax`; las pruebas de Preview deben confirmar que Vercel reenvía `Set-Cookie`, `Cookie`, `Authorization`, métodos y cuerpos sin modificaciones.

## Comprobación en Preview (pendiente)

1. Login/registro: confirmar `Set-Cookie` en DevTools y que el token de refresh no sea legible desde JavaScript.
2. Llamada protegida: verificar `/api/auth/me` con Bearer y la cookie en la solicitud reenviada.
3. Renovación: esperar los 15 minutos del access token, confirmar `POST /api/auth/refresh`, rotación de cookie y reintento protegido.
4. Logout: confirmar expiración de cookie y que un refresh posterior devuelva `401`.
5. Probar GET, POST, PUT, DELETE, multipart y query strings a través del rewrite, además de `/health` y una ruta SPA.

No se configuró el hostname, no se desplegó el Worker ni se probó un rewrite alojado. Las respuestas que el Worker construye como URLs absolutas pueden seguir apuntando a su propio host; para URLs de assets firmados esto requiere validar el CORS del origen Vercel.
