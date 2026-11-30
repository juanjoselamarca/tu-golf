# Bugs LB Open 2026

> Se lee al inicio de cada sesión del LB Open (`docs/MISION_LB_OPEN_2026.md` §0). P0 y P1 van antes que cualquier feature.
> Severidad: **P0** resultado incorrecto o pérdida de datos · **P1** falla probable en cancha · **P2** mejora (backlog).
> P0 y P1 abiertos bloquean el merge y el gate G9.

## Abiertos

| ID | Sev | Línea | Qué pasa (pasos para reproducir) | Esperado | Encontrado por / fecha | Dueño | Estado |
|---|---|---|---|---|---|---|---|
| — | — | — | (sin bugs abiertos) | — | — | — | — |

## Cerrados

| ID | Sev | Qué pasaba | Causa raíz | Fix (PR) | Test que lo cubre | Cerrado |
|---|---|---|---|---|---|---|

## Plantilla de un bug

```
### LB-<n> · P<0|1|2> · <línea L1..L8> · <título corto>
- Pasos: 1… 2… 3…
- Esperado / obtenido:
- Evidencia: (captura, log, test que falla)
- Causa raíz:
- Fix: PR #…  · Test: <archivo:caso>
- Verificado que no rompe: <otros flujos probados>
```
