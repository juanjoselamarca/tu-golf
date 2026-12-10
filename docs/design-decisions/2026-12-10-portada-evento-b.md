# portada-evento-b — Decisión de diseño

**Fecha:** 2026-12-10
**Reporte origen:** pedido directo de Juanjo (grupo 2 del inbox 10-dic: «¿por qué no se pueden agregar fotos?», portada antes del LB Open)
**PR:** ver la rama `feat/portada-evento-b-claude`

---

## Problema (1 línea)

La portada del evento de dos formatos (`/evento/[slug]`), su panel de organizador y la cabecera del en vivo eran tres
pantallas distintas, con la foto tapada por un velo completo y sin poder elegir la foto del evento.

## Variantes consideradas

Renders en `~/.gstack/projects/juanjoselamarca-tu-golf/designs/portada-evento-20261210/` (`A-*`, `B-*`, `C-*`, `html-v2/`).

### Variante A — tarjetas sobrias sin foto protagonista
Nombre y datos sobre fondo liso; la foto como miniatura. Panel con tabla de lo armado.

### Variante B — foto a todo el ancho, velo solo detrás del texto
Foto a todo el ancho con el nombre del evento encima; el velo navy cubre solo el bloque de texto más 40 px de entrada (y arriba se reservan 64 px para los botones). Cada torneo con el
marcador de la copa en dos bloques de equipo (Junior azul, Senior naranja), el titular de prod y «N puntos por jugar ·
gana con N» del motor. Botones «Compartir» y «¿Anotas? Ingresa».

### Variante C — foto recortada en franja con marcador superpuesto
Foto baja con el marcador montado encima; más densidad, menos aire.

## Evaluación objetiva

| Criterio | A | B | C |
|---|---|---|---|
| Cumple `DESIGN.md` (paleta, tipo, spacing, touch ≥44px) | ✅ | ✅ (con la excepción del velo, §13) | ✅ (con excepción) |
| WCAG AA contraste (compositado sobre toda la galería) | ✅ | ✅ | ✅ |
| Consistency con componentes shared | ✅ | ✅ | ✅ |
| Mobile-first | ✅ | ✅ | ✅ |
| Premium / no AI-slop | ❌ (plana) | ✅ | ✅ |

Evaluación de Fable: empate técnico B/C; A queda atrás por plana.

## Elegida

**Variante B.**

## Razón objetiva (no estética)

Empate técnico B/C; Juanjo eligió B (la foto se ve limpia y el marcador no compite con ella). Además decidió que el
panel del organizador sea LA MISMA portada con otros botones: cámara de 44 px sobre la foto, la línea de lo armado y la
acción de cada torneo (Preparar con «Falta:», Iniciar torneo, Ver en vivo). La cabecera del en vivo sigue la misma banda.

## Lecciones / patrón reutilizable

- Una superficie del organizador que muestra lo mismo que ve el público se arma con el componente público + slots
  (`PortadaDosFormatos` con `organizador`), no con una pantalla paralela.
- El velo sobre fotos vive solo detrás del texto (excepción documentada en DESIGN.md §13); no se copia.
- La foto del evento se guarda en `cover_image_url` de los dos torneos (sin columna nueva): guardar o quitar en uno solo
  dejaría la vieja del otro a la vista.

## Correcciones tras la revisión Fable (10-dic)

- Club con su nombre oficial y completo (`clubOficial`), en una sola función para la portada, la cabecera del en vivo y la imagen de WhatsApp: «Jueves 10 dic · C.G. Los Leones».
- Antes de empezar la copa ya muestra 0 a 0 y «7 puntos por jugar · gana con 4» (el motor arma la copa sin tarjetas).
- Torneo terminado con la copa sin definir: «Copa sin definir · faltan N matches», nunca «por jugar».
- Las fotos de la cámara (3-8 MB) se achican en el teléfono y se suben; el límite de 5 MB se mide después de achicar.
- Tiras de la copa con los mismos tokens del en vivo (`EQUIPO_DE_COPA`, `--copa-a`/`--copa-b`: #1D4E89 y #A1450F en claro, #2F6DB5 y #B8561A en oscuro). Blanco encima: 8.39 y 6.22 en claro, 5.28 y 4.79 en oscuro (tira opaca, AA).
