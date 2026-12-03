# Integración del frontend del diseñador

El frontend consume los contratos existentes; esta guía no define ni simula respuestas nuevas del servidor.

## Flujo conectado

- `GET /api/products/models`: obtiene los productos, variantes, superficies imprimibles y plantillas disponibles. El diseñador calcula las dimensiones físicas a partir de `widthMm`, `heightMm` o `diameterMm`.
- `GET /api/projects`, `POST /api/projects`, `PUT /api/projects/:id` y `GET /api/projects/:id`: guardan y recuperan los proyectos del usuario autenticado. Se conserva el formato de canvas de Fabric y las superficies activas.
- `GET /api/assets` y `GET /api/assets/categories`: alimentan la biblioteca compartida existente.
- `POST /api/private-assets` y `GET /api/private-assets/file`: respaldan imágenes privadas y renuevan sus URL al recuperar un proyecto.

Las llamadas autenticadas usan el access token existente y el mecanismo de refresh documentado por el backend. La persistencia local del canvas permite continuar trabajando en el dispositivo; no sustituye el guardado autenticado en proyectos.

## Vistas 2D/3D

El catálogo presenta primero las familias y subcategorías. Los modelos de `GET /api/products/models` se asignan a una subcategoría solo cuando el ID o el nombre lo permite; los no reconocidos quedan visibles como “sin familia/subcategoría verificada”. Las prendas de la colección estática siguen apareciendo dentro de Remeras adultas.

La vista dividida muestra el canvas 2D activo junto al 3D cuando existe un modelo compatible. `tee-classic` conserva su modelo local y sincroniza frente/espalda con las texturas 3D. Su silueta 2D no es un patrón de costura por piezas. Otros productos con hasta dos superficies físicas informadas por la API pueden editar esas áreas 2D; sin modelo 3D y mapeo verificados, la vista 3D queda marcada como pendiente. El editor de más de dos superficies también está pendiente.

Las guías de estampado y las dimensiones proporcionadas por el catálogo se expresan en mm, cm o pulgadas. Son referencias de las superficies de impresión; no deben interpretarse como talles corporales, tolerancias ni especificaciones finales de fabricación.

## Borrador de patrón de remera

Para `tee-classic`, el editor guarda el patrón en el campo opcional `canvas.garmentDesigner` del proyecto existente. No agrega IDs de piezas a `canvas.products[productRef].surfaces`, porque el backend valida esos IDs contra las superficies físicas del catálogo.

El objeto incluye `patternId` (`tee-knit-basic-draft-v1`), unidades, modo de vista, pieza seleccionada, acabado visual, zoom y las seis piezas estables (`front`, `back`, `sleeve-left`, `sleeve-right`, `neckband`, `inner-label`). Cada pieza conserva dimensiones en mm, instrucciones, contornos de corte/costura, zona imprimible y objetos Fabric serializados. En la recuperación, esos objetos se cargan en sus canvas locales `pattern-${pieceId}` y se restaura la configuración del editor.

Las medidas de referencia del borrador son pecho terminado de 1000 mm, largo de cuerpo de 700 mm y margen nominal de 10 mm. La copa de manga y la sisa estiman 404 mm por manga; la banda de cuello estima 414 mm frente a un escote de 460 mm. Son cálculos geométricos paramétricos, no un patrón industrial ni un talle validado. No usar para corte o producción sin revisión de patronista, prueba de calce y validación de fabricante.

La demo pública consultada de BlankBuilder mostró flujo de patrón textil por piezas, vista 3D y controles de tela. No mostró las familias de tazas, platos, gorras ni vasos/botellas. DESIGNAGATH no reutiliza sus modelos ni completa esas familias con geometrías supuestas: las subcategorías sin modelo real se presentan como pendientes.

## Compatibilidad

No se modificaron endpoints, autenticación, datos ni infraestructura. Para extender el patronaje o la vista 3D se necesita consumir los archivos y mapeos que el backend publique y documente; hasta entonces la UI identifica la capacidad como pendiente.
