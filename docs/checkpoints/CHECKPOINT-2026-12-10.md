# ANATHEL DESIGN — Cierre de jornada y checkpoint

**Fecha:** 10/12/2026
**Proyecto:** ANATHEL DESIGN

## A. Estado general de Git

- Rama de trabajo: `checkpoint/2026-12-01-anathel-commerce-disabled`.
- HEAD de entrada al checkpoint: `a512d4615b83d8647542fa968f293cb5736659f9`.
- Al iniciar el cierre no había cambios staged; había 21 archivos modificados y 16 archivos untracked, correspondientes a trabajo acumulado del diseñador, biblioteca, catálogo y Worker. Se conservaron; no se descartó trabajo previo.
- La rama no tenía upstream configurado. `git ls-remote` confirmó que `origin` contiene la rama `checkpoint/2026-12-01-anathel-commerce-disabled` exactamente en el HEAD de entrada. El checkpoint se enviará solo a esa rama, sin force push.
- El hash final del commit de cierre se informa en el informe de la sesión, porque el documento se incorpora dentro de ese commit.

## B. Trabajo y estado funcional

### Biblioteca central y Vintage Comic

- La biblioteca central incluye las categorías declaradas en `src/data/designLibraryCategories.js`, incluida **Cristianos**, subcategorías y estados de licencia.
- La sección Vintage Comic conserva 59 archivos locales y sus referencias. El Worker de prueba sirvió JPG y GIF con HTTP 200.
- La interfaz agrega previsualización con zoom y conserva la posición de desplazamiento al volver a la grilla. Las pruebas frontend verifican estos flujos.
- Los elementos sin licencia informada se identifican como tales y no se habilitan para insertar. El uso de diseños licenciados por D1/R2 está cubierto por pruebas del Worker con fixtures; la carga real de una imagen de la biblioteca desde un navegador autenticado no se validó visualmente.
- No se descargaron imágenes ni se incorporaron recursos externos durante el cierre.

### Diseñador, modelos y platos

- El catálogo local de D1 contiene seis filas: `tee-classic`, `mug-standard`, `plate-standard`, `bottle-standard`, `glass-standard` y `cooler-standard`. Todas están en `draft`, `active = 0`; `variant_schema = {}`, `print_surfaces = []` y `production_template = {}`.
- No existe `cap-standard` en D1. `plate-square-standard`, `plate-rectangular-standard`, `plate-special-standard` y la gorra aparecen como referencias visuales locales del editor, no como modelos del catálogo operativo.
- Los fallbacks de placa de aluminio y plato conservan proporciones visuales, pero no valores de tamaño en mm. Esos valores se retiraron en este cierre porque no tenían evidencia en las migraciones disponibles. Ninguna superficie de esos fallbacks se considera físicamente verificada.
- Los cuatro platos usan formas paramétricas de referencia. Para círculo, cuadrado y rectángulo, los factores del recorte 2D se corresponden con las proporciones declaradas por la geometría de referencia 3D. Esto solo confirma coherencia matemática del código: no hay inspección visual aprobatoria ni evidencia de geometría física real.
- La forma especial no está visualmente aprobada: el contorno 2D usa un polígono y el 3D una curva Bézier, por lo que no se ha demostrado que coincidan.

### Gorra

- El recurso `public/3models/red-baseball-cap.glb` está incluido en el build y el Worker local lo sirvió con HTTP 200 (`model/gltf-binary`).
- El componente usa una superficie independiente colocada mediante coordenadas fijas. No se verificó visualmente su alineación con el panel frontal, UV ni oclusión respecto de visera, laterales y parte trasera. El decal de la gorra queda **pendiente**, y la gorra no es un modelo operativo.

### DTF, UV DTF y comercio

- Se conservaron los flujos y controles existentes de DTF/UV DTF; los cambios de biblioteca agregan clasificación y restricciones de licencia, sin habilitar fabricación.
- Las funciones comerciales siguen bloqueadas. En el Worker local `/api/orders` respondió HTTP 503. No se habilitaron pedidos ni pagos.

### Persistencia del diseñador

- La prueba Playwright descrita al iniciar esta jornada no completó un ciclo inequívoco de guardar, abandonar y reabrir el proyecto conservando escala 140 %, giro 15° y posición. Hubo selectores de canvas duplicados y dificultad para llegar a Proyectos; los snapshots/localStorage parciales no prueban recuperación completa.
- El Worker real rechazó el guardado de un proyecto con un modelo borrador. Las pruebas unitarias también verifican este bloqueo.
- La D1 local no tiene modelos activos. No se probó un guardado y recuperación real de proyecto con modelo operativo. La persistencia de proyectos queda pendiente.

### Migraciones y catálogo

- La consulta local confirma aplicadas `0001_core_identity.sql` a `0006_product_model_drafts.sql`.
- `0006` mantiene los seis modelos como borradores, con evidencia y geometría vacías; su documento de reversión propone revertir código y conservar columnas, triggers y filas para evitar pérdida de referencias.
- La migración se consultó en modo local; no se aplicaron migraciones durante este cierre ni se modificó D1 remoto.

### Integración local con Cloudflare

- Vite construye `dist`; el Worker existente `anathel-design-api` sirve esos activos y continúa atendiendo la API.
- `wrangler.jsonc` configura `dist`, fallback SPA y prioridad del Worker para `/api`, `/api/*` y `/health`.
- `npm run build:cloudflare` establece llamadas API relativas al mismo origen, sin depender del `VITE_BACKEND_URL` de `.env.local`.
- Se comprobó expresamente que `npm run build` estándar sí incorpora la URL loopback de desarrollo disponible en el entorno; para el bundle Cloudflare se debe usar `npm run build:cloudflare`.
- El Worker correcto sigue vinculado en local a `DB` (`anathel-design-db`) y `PRIVATE_ASSETS` (`anathel-design-assets`). No se creó otra base ni otro bucket.

## C. Arquitectura local revisada

- Entrada frontend: `index.html` → `src/main.jsx`; Vite/React Router gestiona `/login`, `/disenar` y las demás rutas.
- Worker: `cloudflare-worker-prototype/anathel-design/worker.mjs`, que envuelve el Worker compartido de `cloudflare-worker-prototype/src/index.mjs` y conserva el bloqueo comercial.
- API: rutas bajo `/api/*`; las rutas desconocidas responden 404. El Worker usa cookies de sesión HttpOnly, SameSite=Lax y Path `/api/auth`; añade Secure en HTTPS. Las llamadas frontend autenticadas usan credenciales incluidas.
- D1: binding local `DB`; R2: binding local `PRIVATE_ASSETS`.
- Wrangler mostró ambos bindings en modo `local`. El ID de D1 del `wrangler.jsonc` es un marcador local y no permite desplegar sin configurar el ID de la D1 existente.
- Activos públicos inventariados: 64 archivos, incluidos 59 Vintage Comic y dos GLB. Ningún archivo supera 25 MiB; `02.glb` ocupa 17,47 MiB y el GLB de gorra 1,34 MiB.
- No se identificó un import de módulos nativos de Node en el grafo principal del Worker; las dependencias de servidor del repositorio que no forman parte de ese grafo no fueron trasladadas.

## D. Validaciones y resultados

### Builds y código

| Comando | Resultado |
| --- | --- |
| `npm run build` | Aprobado. Vite compiló 1044 módulos. Aviso de chunk Three.js de ~970 kB sin minificar. El bundle estándar contiene la URL loopback local; no usarlo para Cloudflare. |
| `npm run build:cloudflare` | Aprobado. Vite compiló 1044 módulos. Mismo aviso de chunk Three.js. Bundle sin `localhost:8787` ni `127.0.0.1:8787`; no se encontraron nombres de secretos inspeccionados. |
| `npx vitest run src` | 24 archivos y 99 pruebas aprobadas. |
| `npm run test:unit` (en `cloudflare-worker-prototype`) | 12 pruebas del Worker aprobadas. Incluye licencias, propiedad, estados del catálogo, datos de borrador y rechazo de uso operativo. Usa fixtures/mocks, no acredita D1/R2 remotos. |
| ESLint selectivo de los archivos de catálogo, geometría y API cambiados | Aprobado para el conjunto ejecutado después del ajuste del fallback. |
| `npm run lint` | Falló: 2640 errores. ESLint recorre árboles `.wrangler` con bundles y código de extensiones generados; también encuentra código preexistente, incluido `backend/controllers/paymentController.js`, y una regla `react-hooks/set-state-in-effect` en `ProjectManager.jsx:106`. No se ocultó ni se corrigió código ajeno al cierre. |
| `git diff --check` | Aprobado; Git emitió avisos de normalización LF/CRLF, sin errores de whitespace. |

### HTTP real local

- Vite en `http://localhost:5173`: `/login` y `/disenar` respondieron HTTP 200.
- Worker con la configuración nueva, iniciado aislado en `127.0.0.1:8790`: `/login` y `/disenar` 200 HTML; `/api/products/models` y `?includeDrafts=true` 200; ruta API inexistente 404; `/api/orders` 503; `/health` 200.
- En el mismo Worker, JPG, GIF, textura PNG y ambos GLB respondieron HTTP 200 con tipos de contenido adecuados.
- El proceso preexistente del puerto 8787 permaneció intacto: su API respondió, pero `/login`, `/disenar`, imágenes Vintage Comic y el GLB de gorra dieron 404. No es la configuración estática integrada que se verificó en 8790.
- Estas son comprobaciones HTTP, no prueba de renderizado en navegador. La conexión al navegador integrado no pudo establecerse; por ello no se declara validada visualmente la UI ni la carga/decodificación de los modelos.

### D1/R2 y autenticación local real

- Wrangler, con `--local`, reportó `No migrations to apply`. La tabla local `d1_migrations` contiene 0001–0006. Una consulta SELECT devolvió exactamente los seis modelos indicados, en borrador y con JSON vacío.
- En una prueba local previamente autorizada se usó una cuenta sintética: registro 201; contraseña incorrecta y usuario inexistente 401; login y refresh válidos 200; logout 200; refresh posterior y acceso revocados 401. Se comprobaron los atributos de cookies sin copiar sus valores. La cuenta y los registros asociados se eliminaron y se verificó la limpieza.
- También se probó localmente un flujo de avatar D1/R2: carga, URL firmada, recuperación, eliminación y URL invalidada después de borrar. No se guardaron tokens ni secretos en este documento.
- Son pruebas sobre servicios locales de Wrangler. No equivalen a una prueba de recursos Cloudflare remotos.

## E. Riesgos y pendientes

1. No hay validación visual real en navegador para platos, gorra, biblioteca ni persistencia.
2. El contorno de plato especial 2D/3D difiere en sus primitivas; requiere reconciliación y revisión visual antes de aprobarlo.
3. El decal de gorra tiene posición/curvatura codificadas como referencia, sin comprobación contra UV o panel frontal; no aprobar para impresión.
4. No hay dimensiones físicas verificadas para los seis modelos del catálogo; todos siguen borrador e inactivos. No activar modelos.
5. No se completó una prueba real de reapertura de proyecto con transformaciones conservadas; tampoco puede probarse flujo operativo mientras no haya modelo activo legítimamente verificado.
6. El bundle estándar depende de la URL loopback de este entorno. Configurar el proceso de CI/despliegue para ejecutar `npm run build:cloudflare`.
7. Falta el ID remoto de la D1 existente, la configuración del binding al bucket R2 existente, `FRONTEND_ORIGINS` productivo, secretos de autenticación y un dominio/ruta. No se consultaron ni modificaron valores secretos.
8. `workers_dev` está desactivado; no existe aquí configuración de dominio definitivo.
9. El lint global sigue bloqueado por el conjunto de errores descrito.

## F. Restricciones observadas

- No se desplegó ni se publicó.
- No se modificó producción, DNS ni Vercel.
- No se ejecutó migración remota ni se escribió en D1 remoto/R2 remoto.
- No se habilitó comercio ni se activaron modelos.
- No se editaron archivos `.env`, `.env.local` ni `.dev.vars`, y no se incluyó `dist`.
- No se hicieron `reset`, `clean`, rebase ni operaciones destructivas. No se cerraron procesos preexistentes.

## G. Próxima sesión

Primera tarea: **AUDITORÍA FINAL PREVIA AL DESPLIEGUE DE ANATHEL DESIGN**, inicialmente de solo lectura. Revisar rama/HEAD/Git, binding real D1/R2, identificadores marcadores, bundle correcto, URL loopback, secretos, prioridad de rutas API, fallback SPA, catálogo/modelos y bloqueo comercial. Enumerar aprobaciones, bloqueos y el comando previsto; no desplegar, migrar, editar ni publicar sin autorización explícita.

Comando previsto para una etapa futura, no ejecutado:

```powershell
npm run build:cloudflare
Set-Location cloudflare-worker-prototype/anathel-design
npx wrangler deploy --config wrangler.jsonc
```

Antes de considerar ese comando debe configurarse, mediante el procedimiento aprobado, el ID de la D1 existente, el binding R2, los secretos requeridos, `FRONTEND_ORIGINS` y el dominio/ruta. El repositorio no queda declarado publicado ni listo para producción.
