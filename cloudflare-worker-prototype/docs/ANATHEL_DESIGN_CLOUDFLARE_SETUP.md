# ANATHEL DESIGN: configuración local de Cloudflare

Esta preparación usa el Worker `anathel-design-api` y bindings exclusivos de ANATHEL DESIGN. No contiene IDs remotos ni secretos. `anathel-design/wrangler.jsonc` configura `DB` con el nombre local `anathel-design-db` y `PRIVATE_ASSETS` con `anathel-design-assets`.

El `database_id` del archivo es un UUID sintético reservado para el estado local de Wrangler; **no identifica una base Cloudflare**. La configuración desactiva `workers_dev` y no incluye `account_id`, rutas, KV ni credenciales. Los comandos locales fijan un directorio `--persist-to` exclusivo para que D1 y R2 no compartan estado con otras configuraciones.

## Validar sólo en local

Desde `cloudflare-worker-prototype`, entra primero al directorio de configuración exclusivo. Esto evita que Wrangler cargue por defecto archivos `.dev.vars` de otros proyectos ubicados junto al Worker compartido:

```powershell
Push-Location .\anathel-design
New-Item -ItemType Directory -Force ..\.wrangler\anathel-design-wrangler-home | Out-Null
$env:XDG_CONFIG_HOME = (Resolve-Path ..\.wrangler\anathel-design-wrangler-home).Path
npx wrangler d1 migrations apply anathel-design-db --local --config wrangler.jsonc --persist-to ..\.wrangler\anathel-design-clean-local-state
npx wrangler dev --local --config wrangler.jsonc --port 8790 --persist-to ..\.wrangler\anathel-design-clean-local-state
```

Wrangler sirve el Worker en `http://127.0.0.1:8790`. La carpeta `.wrangler/anathel-design-clean-local-state` es específica de la nueva secuencia. La D1 local anterior, `.wrangler/anathel-design-local-state`, conserva sus cinco migraciones y no debe reutilizarse con esta secuencia. Al terminar el servidor, ejecuta `Pop-Location`. No uses `--remote` para esta validación.

## Preparar recursos remotos en una etapa futura

Los siguientes comandos están documentados para una etapa autorizada posterior; **no se ejecutaron**. Antes de usarlos, confirma que la cuenta Cloudflare activa pertenece a ANATHEL DESIGN y que esos nombres no están ocupados por otros recursos. Ejecutarlos con esa cuenta crearía recursos remotos:

```powershell
Push-Location .\anathel-design
npx wrangler d1 create anathel-design-db
npx wrangler r2 bucket create anathel-design-assets
Pop-Location
```

Después de crear la base, copiar el `database_id` devuelto por Wrangler en `anathel-design/wrangler.jsonc`, sustituyendo el UUID local sintético. Confirmar también que el nombre y la cuenta corresponden a ANATHEL DESIGN. Sólo entonces, si se autoriza aplicar las migraciones remotas:

```powershell
Push-Location .\anathel-design
npx wrangler d1 migrations apply anathel-design-db --remote --config wrangler.jsonc
Pop-Location
```

Este documento no incluye un comando de despliegue.

## Compatibilidad y contenido de las migraciones

La nueva secuencia `anathel-design/migrations` contiene sólo estructura técnica en tres pasos: identidad/autenticación; modelos y proyectos; assets y diseños comunitarios. Conserva metadatos en D1 y deja los bytes en R2 (`PRIVATE_ASSETS`). No carga modelos, productos, talles, precios ni especificaciones de proveedor. `product_variants` se omite porque el Worker actual no consulta esa tabla.

La secuencia original `../migrations` permanece intacta y no se usa por la configuración ANATHEL DESIGN. No reutilices la D1 local que ya registró esos nombres de migración: ambas secuencias numeran desde 0001 y tienen esquemas distintos. La nueva base local y la futura remota deben ser nuevas y vacías.

## Límite de compatibilidad actual

El Worker fuente todavía contiene endpoints de órdenes y pagos que consultan `store_products`, `orders`, `payments` e historiales. Esas tablas quedan deliberadamente fuera de esta secuencia, por lo que dichos endpoints no funcionarán con esta D1. No se agregaron tablas comerciales para ocultar esa incompatibilidad; antes de habilitar esos endpoints se requiere una decisión de alcance y una migración comercial separada.
