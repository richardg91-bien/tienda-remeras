# Entorno Cloudflare independiente para DESIGNAGATH

Esta configuración prepara el Worker `designagath` con D1 y R2 separados del entorno local y de cualquier recurso de ATLAS. No crea recursos, aplica migraciones ni despliega.

## Archivos y límites

- `wrangler.designagath.example.jsonc` es la plantilla independiente. Mantiene los bindings requeridos por el Worker (`DB` y `PRIVATE_ASSETS`) y apunta a la carpeta de migraciones existente.
- `wrangler.jsonc` sigue siendo la configuración local actual; no usarla para publicar DESIGNAGATH.
- El archivo operativo `wrangler.designagath.jsonc` debe copiarse de la plantilla, rellenarse y mantenerse local/ignorado por Git.
- `workers_dev: true` prepara el endpoint workers.dev. El hostname esperado `designagath.atlas-gestion.workers.dev` depende de que la cuenta Cloudflare seleccionada tenga el subdominio `atlas-gestion`; confirmarlo antes de publicar.
- La plantilla no configura `account_id`, rutas personalizadas, bases, buckets ni secretos de ATLAS.

## Recursos que faltan

1. Una base D1 independiente, sugerida como `designagath-db`; falta su UUID.
2. Un bucket R2 privado independiente, sugerido como `designagath-private`.
3. La cuenta Cloudflare correcta con el subdominio workers.dev `atlas-gestion`, si ese hostname es requisito.
4. El origen exacto del frontend DESIGNAGATH para `FRONTEND_ORIGINS`.
5. Cuatro secretos independientes para el Worker DESIGNAGATH: `JWT_SECRET`, `JWT_REFRESH_SECRET`, `ASSET_URL_SECRET` y `RATE_LIMIT_SECRET`. Los valores deben ser distintos entre sí y no compartirse con ATLAS ni con el entorno local.

La configuración actual conserva `PAYMENT_SIMULATION=true`; no configura un proveedor de pagos real. Los bytes privados siguen ligados al binding R2 y no se publica el bucket.

## Siguiente etapa autorizada por separado

Ejecutar desde `cloudflare-worker-prototype` y solo después de autorizar la creación remota:

```powershell
npx wrangler d1 create designagath-db
npx wrangler r2 bucket create designagath-private
Copy-Item wrangler.designagath.example.jsonc wrangler.designagath.jsonc
```

Copiar el UUID de D1 devuelto por Wrangler y reemplazar el placeholder de `database_id`. Reemplazar `FRONTEND_ORIGINS` por el origen HTTPS exacto del frontend. Confirmar en la cuenta Cloudflare activa que corresponde al subdominio `atlas-gestion`. No copiar el ID ni el nombre de recursos ATLAS.

Revisar configuración y migraciones antes de aplicarlas:

```powershell
npx wrangler deploy --dry-run --config wrangler.designagath.jsonc
npx wrangler d1 migrations list designagath-db --remote --config wrangler.designagath.jsonc
```

Cuando se haya verificado que D1 es el de DESIGNAGATH y exista aprobación para inicializarlo, aplicar únicamente las migraciones numeradas:

```powershell
npx wrangler d1 migrations apply designagath-db --remote --config wrangler.designagath.jsonc
```

Guardar cada secreto de forma interactiva; Wrangler solicitará el valor. Generar valores nuevos e independientes para DESIGNAGATH:

```powershell
npx wrangler secret put JWT_SECRET --config wrangler.designagath.jsonc
npx wrangler secret put JWT_REFRESH_SECRET --config wrangler.designagath.jsonc
npx wrangler secret put ASSET_URL_SECRET --config wrangler.designagath.jsonc
npx wrangler secret put RATE_LIMIT_SECRET --config wrangler.designagath.jsonc
```

Antes del primer despliegue, revisar el nombre del Worker, la cuenta activa, el UUID de D1, el nombre del bucket, el origen permitido, los secretos independientes y que R2 no tenga acceso público. Solo con autorización explícita:

```powershell
npx wrangler deploy --config wrangler.designagath.jsonc
```

El hostname final se confirma en la salida/dashboard de Cloudflare; no se considera verificado solo por el nombre local del Worker.
