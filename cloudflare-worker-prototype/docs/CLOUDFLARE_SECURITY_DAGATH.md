# DAGATH: preparación de controles de seguridad de Cloudflare

Este documento prepara controles locales y pasos de dashboard. **No se habilitó ninguna función, no se cambió una zona, no se creó un recurso y no se verificó el plan de la cuenta.** La disponibilidad indicada abajo es la publicada por Cloudflare; el plan real y la elegibilidad del dominio se deben confirmar en el dashboard.

## Estado y requisito de arquitectura

El hostname previsto en la configuración de ejemplo es `designagath.atlas-gestion.workers.dev`; el Worker local usa otro nombre y no tiene ruta remota. `workers.dev` está administrado por Cloudflare, no por la zona de DAGATH. Por eso no se debe asumir que las reglas WAF, Rate Limiting o Hotlink Protection configuradas en una zona propia inspeccionarán ese hostname. Cloudflare recomienda un Custom Domain o una Route para producción y documenta `workers.dev` como sitio Free/hobby. Además, el proxy Vercel actual llama al Worker: en una integración así Cloudflare recibe la conexión de Vercel, no la conexión de navegador original.

Para controlar peticiones en el edge de Cloudflare, la futura arquitectura debe dar al Worker un hostname propio dentro de una zona activa y proxied (por ejemplo, un subdominio `api` del dominio que se confirme), y hacer que el proxy Vercel lo use como destino. Antes hay que confirmar dominio, titularidad y DNS; no se propone agregar un dominio supuesto al Wrangler.

La autorización de la aplicación sigue siendo obligatoria incluso con controles de edge. Los endpoints privados verifican JWT/propiedad y las descargas usan URLs firmadas temporales; Hotlink Protection no sustituye esas comprobaciones ni impide guardar/capturar una imagen que el navegador ya recibió.

## Disponibilidad publicada por plan

| Control | Free | Pro | Business | Enterprise | Aplicación para DAGATH |
| --- | --- | --- | --- | --- | --- |
| WAF custom rules | Sí, hasta 5 reglas | Sí, hasta 20 | Sí, hasta 100 | Sí, hasta 1.000 | Útiles para rutas API en una zona propia; límites dependen del plan. |
| WAF managed rules | Free Managed Ruleset | Cloudflare Managed y OWASP además del Free | Cloudflare Managed y OWASP además del Free | Cloudflare Managed y OWASP además del Free | Empezar con reglas administradas en modo de menor impacto/revisar eventos; vigilar multipart y JSON. |
| Rate Limiting | 1 regla | 2 reglas | 5 reglas | Hasta 100, según contrato | Campos de conteo y mitigación varían por plan. |
| Hotlink Protection | Sí | Sí | Sí | Sí | Solo disuasión para extensiones de imagen soportadas; no para autorización de assets privados. |
| Bot Fight Mode | Sí para cuentas Free | Super Bot Fight Mode | Super Bot Fight Mode | Bot Management según contrato | Bot Fight Mode Free se aplica ampliamente; observar impacto antes de usar. |
| Block AI bots | Controles de bots IA disponibles | Controles de bots IA disponibles | Controles de bots IA disponibles | Controles y opciones según producto/contrato | Revisar categorías por separado; no bloquear Search si se busca indexación. |
| Turnstile | Free: hasta 20 widgets y desafíos ilimitados | — | — | Enterprise con límites mayores/branding | El widget es gratuito; requiere integración de cliente y validación Siteverify del lado servidor. |

La matriz resume documentación oficial consultada el 1 de diciembre de 2026. Cloudflare puede modificar planes, límites y nombres de controles; revisar el plan mostrado para la zona antes de activar.

## Configuración que preparar en el dashboard (sin activar todavía)

### 1. WAF administrado

En la zona que se confirme, abrir **Security rules / WAF > Managed rules**. Revisar el conjunto disponible para el plan. Empezar con las reglas administradas del plan, revisar Security Events con tráfico de prueba y falsos positivos y después activar acciones. No excluir `/api/*` entero: eso quitaría inspección justo a las rutas que se quieren proteger. Evaluar cuidadosamente requests multipart de hasta 8 MiB: en Free el análisis del cuerpo llega hasta 1 MiB, por lo que no se debe asumir inspección completa de cargas grandes.

No aplicar una regla genérica `Managed Challenge` a `/api/*`, `/api/auth/*` ni a descargas: la respuesta interactiva no es una respuesta API JSON y puede romper login, refresh y el editor. Usar las validaciones del Worker y Turnstile integrado en las pantallas cuando se implemente.

### 2. Reglas custom iniciales

Crear primero como regla de observación si el plan/dashboard ofrece esa acción; revisar eventos y luego elegir acción con datos. No bloquear navegadores por `Referer`, User-Agent o ausencia de `Origin` de forma general: esos encabezados no son autorización fiable y algunos clientes legítimos no los envían.

Expresiones de alcance para revisión (reemplazar el hostname por el dominio confirmado):

```text
http.host eq "api.DOMINIO-CONFIRMADO" and starts_with(http.request.uri.path, "/api/")
```

Para inspeccionar solo autenticación:

```text
http.host eq "api.DOMINIO-CONFIRMADO" and http.request.uri.path in {"/api/auth/login" "/api/auth/register"}
```

No desplegar una regla de bloqueo basada únicamente en estas expresiones: son filtros de alcance, no una política completa de detección.

### 3. Rate Limiting

El Worker ya limita login/registro mediante un contador D1 por IP (10 intentos por ventana de 15 minutos por configuración predeterminada) y limita likes anónimos. Cloudflare puede filtrar antes de invocar el Worker y reducir carga, pero no reemplaza ese control, en especial con tráfico distribuido.

**Riesgo de proxy:** cuando Vercel hace el rewrite server-side, Cloudflare ve la IP de salida de Vercel. Una regla contada por IP en el hostname API podría agrupar usuarios legítimos y bloquearlos a todos; la IP del cliente en encabezados reenviados solo debe usarse si la cadena proxy es confiable y está autenticada. Con la configuración actual no aplicar límites bajos por `ip.src` a `/api/*`. Primero medir la IP observada y diseñar una señal confiable de identidad/origen. El límite D1 actual también puede agrupar solicitudes detrás del proxy y requiere verificación con una Preview antes de considerar los umbrales efectivos.

Preparar reglas separadas cuando el plan lo permita:

- Login y registro: contar por IP y ruta; configurar un umbral superior a los reintentos normales observados y revisar Security Events antes de bloquear. La ruta de login y registro puede compartir regla/contador en Free.
- Descarga de imágenes: limitar por host y ruta de entrega firmada; umbral basado en tráfico real. Una URL firmada es una credencial temporal al portador, así que no usar una regla por `Referer` como sustituto.
- No poner un desafío interactivo delante de las APIs. Si la regla produce bloqueos, confirmar cómo se serializa la respuesta y validar login, refresh, cargas y guardado del editor desde el proxy Vercel.

Los límites concretos no se fijan aquí porque faltan el plan, el hostname y métricas legítimas; un valor arbitrario puede bloquear clientes detrás de NAT.

### 4. Bot Fight Mode y bots de IA

No activar Bot Fight Mode sin una prueba de compatibilidad: en Free se aplica a todo el tráfico de la zona y puede desafiar clientes automatizados legítimos. Si la zona usa una integración de Vercel o APIs server-to-server, verificar primero el flujo real a través de esa zona. Para planes con Super Bot Fight Mode, observar categorías y aplicar controles graduales.

En controles de AI bots, decidir por propósito. Una postura inicial razonable es bloquear entrenamiento (Training), evaluar Agent según el uso esperado, y mantener Search permitido si se desea indexación. No tratar `robots.txt` como control de acceso: los archivos privados siguen dependiendo de autenticación y autorización.

### 5. Hotlink Protection y recursos estáticos

Hotlink Protection está disponible en todos los planes listados por Cloudflare. Protege hotlinking de determinados formatos (GIF, ICO, JPG/JPEG y PNG) comprobando `Referer`; Cloudflare permite solicitudes cuyo `Referer` esté vacío. No cubre por sí sola todos los formatos servidos por el Worker (por ejemplo WebP/SVG), ni protege frente a descarga directa/copia después de recibir el archivo.

Activarla solo para recursos estáticos públicos aptos, una vez que estos se sirvan desde un hostname de zona propio y se haya comprobado la ruta del navegador. No aplicarla a páginas de la aplicación, endpoints `/api/*`, URL firmadas ni recursos cargados desde otro dominio usado por el editor. La app actual entrega imágenes mediante el Worker y URLs firmadas bajo una ruta API, no como un directorio público de imágenes; Hotlink Protection no es la capa adecuada para esos objetos.

Mantener originales en R2 privado, sin dominio público del bucket. Las descargas privadas deben continuar con autorización de servidor o firma corta, comprobación de propiedad antes de emitir la firma, vencimiento de cinco minutos y `Cache-Control: private, no-store`. El Worker ya emite esos encabezados. Para previews públicos, servir una derivación de resolución adecuada; no exponer originales de impresión cuando el cliente solo necesita una preview.

### 6. Turnstile

Turnstile Free puede usarse en los formularios de login y registro, pero el backend actual **no valida tokens de Turnstile** y el frontend actual no envía uno. Por tanto, no crear aún una configuración que exija el widget: activar el widget sin verificación server-side no protege la API, y exigirlo en el frontend sin desplegar el backend rompería acceso.

Pasos cuando se autorice esa integración:

1. Crear un widget para los hostnames definitivos de Vercel; usar claves distintas para Preview y Production.
2. Integrar el widget solo en login/registro y enviar el token de un solo uso con el JSON de esas solicitudes.
3. Validar desde el Worker con `https://challenges.cloudflare.com/turnstile/v0/siteverify`, comprobar `success`, hostname y `action`; rechazar ante fallo o timeout. Nunca validar el secreto en el navegador.
4. Guardar la secret key en Cloudflare Worker Secrets como `TURNSTILE_SECRET_KEY`; guardar solo sitekey pública en el frontend. No almacenar tokens en D1 ni logs.
5. Probar con widget de prueba, luego Preview; cubrir token ausente, inválido, expirado, replay, hostname incorrecto, timeout y éxito antes de exigirlo en producción.

## Revisión de compatibilidad antes de activar reglas

Usar un entorno Preview/canario y cuentas sintéticas. Confirmar:

1. Login, registro, refresh con cookie, logout y llamadas JWT.
2. Guardado/apertura del proyecto, carga multipart, renovación de URL firmada y descarga desde el editor.
3. CORS entre el origen Vercel y el hostname API; las respuestas firmadas no deben cachearse públicamente.
4. Errores 401/403/413/415/429 del Worker atraviesan el proxy sin convertirse en HTML de challenge.
5. Consultar eventos y falsos positivos con distintas redes/dispositivos antes de endurecer acciones.

Cloudflare Hotlink Protection, WAF, Bot Fight Mode, reglas de zona y controles AI bots no están activos ni verificados para DAGATH. No se inspeccionó una cuenta Cloudflare ni se modificaron configuraciones remotas.

## Fuentes oficiales

- [WAF: disponibilidad por plan](https://developers.cloudflare.com/waf/)
- [Managed Rules y límite de inspección del body](https://developers.cloudflare.com/waf/managed-rules/)
- [Rate Limiting: disponibilidad y campos por plan](https://developers.cloudflare.com/waf/rate-limiting-rules/)
- [Hotlink Protection: extensiones y funcionamiento](https://developers.cloudflare.com/waf/tools/scrape-shield/hotlink-protection/)
- [Bot Fight Mode Free](https://developers.cloudflare.com/bots/plans/free/)
- [Controles de tráfico de AI bots](https://developers.cloudflare.com/changelog/post/2026-07-01-ai-traffic-options/)
- [Turnstile: planes y límites](https://developers.cloudflare.com/turnstile/plans/)
- [Workers `workers.dev` y limitaciones](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/)
- [Workers Custom Domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)
- [Turnstile server-side validation](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/)
