# Reversión de `0006_product_model_drafts.sql`

Esta migración ya fue aplicada en la D1 local. Su estrategia de reversión es
conservadora: revertir el código del Worker y del frontend que consume
`catalog_status`, manteniendo las columnas, restricciones, triggers y filas
añadidas. El esquema anterior puede ignorar esas columnas adicionales, y los
modelos sembrados permanecen inactivos.

No ejecutar `DROP COLUMN`, eliminar triggers ni borrar las seis filas como parte
de un rollback automático. `product_models` puede estar referenciada por
proyectos u otros datos locales; una eliminación exige auditar esas referencias
y aprobar una migración posterior específica. Para volver a habilitar modelos,
se requiere evidencia de dimensiones y superficies, registrada conforme a las
restricciones de estado de la migración.
