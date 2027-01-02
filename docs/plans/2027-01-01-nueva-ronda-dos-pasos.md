# Nueva ronda en dos pasos — plan de implementación

> 1-ene-2027. Diseño aprobado por Juanjo (boceto 30 + prototipo tocable). Plan diseñado por `refactor-arquitecto`;
> lo ejecuta `ingeniero` por etapas y cada PR lo revisa un `revisor-fable` nuevo. Zona crítica
> (`.github/critical-zone-paths.txt`): label `fable-reviewed` en cada PR.
>
> **Fuente de verdad del diseño** (pantallas, textos, reglas de interacción):
> `C:\Users\juanj\.gstack\projects\juanjoselamarca-tu-golf\designs\ronda-libre-20261225\prototipo\proto.src.html`
> (vistas en `VISTAS`; `inicio`, `fin`, el selector Gratis/Pro y «reiniciar» son andamiaje del prototipo).
> El prototipo es maqueta: la lógica real vive en los hooks y en `src/golf/`. Nada de reimplementar reglas de golf en la vista.

## 0. Objetivo y alcance

- **Entra:** nueva vista de `/ronda-libre/nueva` en dos pasos, detrás de un interruptor de runtime, sobre los mismos hooks y el mismo `POST` de creación.
- **No entra:** Navbar ni otro archivo protegido, la API de creación, reglas de golf nuevas, borrar la pantalla actual, guías de formato nuevas.
- **Regla de producto:** no se elimina ninguna capacidad que la app tiene hoy; se reubica.

## 1. Inventario: dónde queda cada capacidad

| Capacidad hoy (fuente) | Destino | Hueco y propuesta |
|---|---|---|
| Tarjeta del club, buscador, favoritos, «Tus últimas rondas» (`CabeceraDeLaCancha`, `CourseSelector`, `RondasRecientes`) | Paso 1: tarjeta. Vista `cancha`: `CourseSelector` tal cual con `bajoElBuscador` | Ninguno. No reimplementar la lista del prototipo |
| Error de tees, reintentar, «Datos parciales» | Paso 1, bajo la tarjeta | El prototipo no lo dibuja: se conserva |
| Hoyos 18/9, nueves en orden, vuelta, salida (`SeccionHoyos`) | Paso 1; la salida pasa a baldosa con hoja | Sacar `HojaDeSalida` de `SeccionHoyos`; el orden sigue en `tocarNueve` |
| Fecha (`LineaDeFecha`, `fechasElegibles`) | Paso 1, baldosa con hoja | El prototipo fija «Hoy…−7, Mañana»: mandan `fechasElegibles` |
| Formatos a la vista y en «Más», «Próximamente» con banner (`SeccionJuego`) | Paso 1 (2×2) y vista `mas` | El prototipo no tiene «Próximamente»: se conserva en `mas` |
| Timba y Skins (`ElegirJuegoTimba`, `ArmarSkins`) | Vistas `timba` y `skins` con los paneles actuales | Ninguno |
| Neto/Gross, «Plan Pro» (`SeccionHandicap`, `NETO_FEATURE_BY_FORMAT` en `src/golf/billing/plans.ts`) | Paso 1 «Score» | Hoy el toque sale a planes y pierde el formulario: hoja «Seguir en Gross / Ver planes» |
| Jugadores: nombre en línea, sugerencias, «¿Es X?» (`ListaDeJugadores`) | Paso 2: lista. Vista `agregar` | «¿Es X?» se cubre con la sección «Con cuenta» al escribir |
| Editar nombre de invitado | Ficha | Hueco del prototipo: campo «Nombre» en la ficha del invitado; renombrar a un vinculado lo desvincula, como hoy en `vincular()` |
| Índice, HCP a mano, tee, teléfono, quitar (`HojaDelHandicap`) | Ficha (misma hoja, evolucionada) | Ver abajo |
| Tee obligatorio aunque sea Gross | Ficha | El prototipo deja la ficha vacía en Gross: el tee se muestra si falta, como hoy |
| «¿Quién anota?» y su regla de ocultar rivales | Paso 2 «Tarjeta» | Mismo estado (`form.elegirQuienAnota`), solo cambia el rótulo |
| Equipos de formato (`SeccionEquipos`) | Paso 2 «Equipos» | El prototipo solo dibuja Scramble 2×2. Best Ball y Foursome usan los mismos grupos y «Cambiar los equipos» abre la hoja actual |
| Solo equipos de club, drives, quién anota (`SoloEquiposDeClub`) | Paso 2 «Equipos» | El prototipo preselecciona «La llevo yo»; el hook no. Manda el hook |
| Ventaja en Match Play Neto (`DiferenciaDeHandicap`) | Paso 2 | Ninguno |
| Parejas de la Timba (`ParejasDeLaTimba`) | Paso 2 | El prototipo solo dibuja el sorteo; las parejas fijas se conservan |
| Repetir ronda (`useRepetirRonda`, `AvisoDeRepetir`) | Vista `cancha` y aviso en ambos pasos | Ninguno |
| CTA, aviso y pie (`PieDeLaRonda`, `texto-del-cta.ts`) | Pie de ambos pasos | `#nueva-ronda-cta` solo en el botón que crea (paso 2) |
| Después de crear (`AbriendoElHoyo`, `PantallaCompartir`) | Igual | Ninguno |

**«HCP a mano» hoy.** El índice ya es editable para cualquier jugador, con cuenta o sin ella:

- Jugador vinculado: `onCampoRival(idx, 'handicap', v)` conserva el `profileId`.
- Creador: `creador.setIndice` es estado local y no toca el perfil.
- HCP a mano: vale solo en Neto y solo para esa ronda (`hooks/hcp-a-mano.ts`).

Diferencias con el prototipo que hay que cerrar:

- Teclado de texto: pasa a `inputMode="decimal"` con filtro de caracteres.
- Falta el botón «Plus»: se agrega al índice.
- HCP a mano: teclado numérico. Chip «Plus» solo si el campo actual ya acepta plus; verificarlo, no ampliar el dominio.

## 2. Arquitectura

**Se reutiliza sin cambios:** todos los hooks de `src/app/ronda-libre/nueva/hooks/`, `src/golf/ronda-libre/validar-nueva-ronda.ts`, `src/golf/handicap-index-range.ts`, `useCampoHandicap`, `useCrearRonda`, `BottomSheet`, `CourseSelector`, los paneles de Timba y Skins, `SeccionEquipos`, `SoloEquiposDeClub`, `PieDeLaRonda`.

**Pieza central: `hooks/useNuevaRonda.ts`.** Hoy el cableado vive en `page.tsx`: orden de hooks, efecto de precarga, cadena de bloqueos y manejadores acoplados. Se mueve entero a un hook que usan las dos vistas. Sin esto, la vista nueva copiaría reglas como «elegir Skins = Stroke Play + anota por todos + Neto».

**Componentes nuevos** (`components/dos-pasos/`, cada uno ≤200 LOC, `FONT_SIZE` obligatorio por ESLint):

| Archivo | Responsabilidad |
|---|---|
| `NuevaRondaDosPasos.tsx` | Elige la vista según el hook de navegación; `inert` mientras `creando` |
| `PasoCancha.tsx` | Paso 1: compone las secciones |
| `GrillaDeFormato.tsx` | 2×2 y celda «Más» |
| `BaldosasFechaYSalida.tsx` | Dos baldosas y sus hojas |
| `VistaCancha.tsx`, `VistaMasFormatos.tsx`, `VistaTimba.tsx`, `VistaSkins.tsx` | Envoltorios de los componentes actuales, con cabecera y «Listo» |
| `PasoJugadores.tsx`, `FilaDelJugador.tsx`, `AvisosDeIndice.tsx` | Lista, resumen tocable y avisos |
| `PasoEquipos.tsx` | Formatos de equipo y solo equipos |
| `VistaAgregarJugador.tsx`, `ListaHasJugadoCon.tsx` | Selección múltiple, «Con cuenta», «Sin cuenta» |
| `CabeceraDeVista.tsx`, `LineaDeAyuda.tsx` | Título con atrás; sublínea de ayuda |

**Navegación: `hooks/navegacion-de-nueva-ronda.ts` (puro) y `useVistaDeNuevaRonda.ts`.**

- Tipo `Vista = 'paso1'|'cancha'|'mas'|'timba'|'skins'|'paso2'|'agregar'|'ficha'`, con tabla `ATRAS` y `hoja` abierta.
- Cada abrir es `window.history.pushState` en la misma ruta con `?vista=`. El repo ya usa `replaceState` así en `usePestanaDelPanel.ts`; no usar `router.push`, que puede remontar la página.
- Cada cerrar desde la UI es `history.back()`. El estado cambia solo en el `popstate`, así el botón atrás del teléfono y el de pantalla hacen lo mismo.
- Las hojas también son entradas: atrás cierra la hoja, no la vista.
- Recarga: el formulario vive en memoria, así que al montar con `?vista=` se limpia con `replaceState` y se entra por la regla de entrada.
- Entrada directa al paso 2: `replaceState(paso1)` + `pushState(paso2)`, para que atrás lleve al paso 1.

**Interruptor.** El repo solo tiene constantes de compilación (`src/lib/auth/skins-libre-abierto.ts`) y permiso por usuario (`timba_probadores`). Prod sale de la rama `production`, así que una constante exige promover. Propuesta, con una migración:

- Tabla `interruptores (clave text pk, valor text, actualizado_en)`, RLS activa y sin políticas (solo service role).
- `GET /api/ronda-libre/pantalla` devuelve `{ pantalla: 'apagado' | 'a_pedido' | 'todos' }`.
- `POST /api/admin/interruptores`, solo admin, con botón en el panel: Juanjo lo cambia desde el teléfono, sin deploy ni SQL.
- `hooks/usePantallaDeNuevaRonda.ts` falla cerrado: error o más de 2 s devuelve la clásica. Una vez montada, la variante no cambia.
- `a_pedido`: la nueva solo con `?pantalla=dos-pasos` (vista previa y e2e). `todos`: la nueva, y `?pantalla=clasica` mantiene vivos los e2e viejos. `apagado`: ignora el parámetro.
- Si la tabla no existe todavía (migración sin aprobar), el `GET` responde `apagado`.

## 3. Etapas

| PR | Alcance | Tests obligatorios | Terminado cuando | Riesgo |
|---|---|---|---|---|
| **1. `useNuevaRonda`** | Mover el cableado de `page.tsx` al hook; `page.tsx` queda como vista clásica. Cero cambio visible | `useNuevaRonda.test.ts`: orden de la cadena de bloqueos, los tres manejadores acoplados, precarga una sola vez y solo sin `courseId`. e2e existentes sin tocar | `page.tsx` sin lógica; `crear-ronda-toques` y `scorer-nueva-wizard` verdes | Alto |
| **2. Datos y golf** | `agregarRivales(bases)`; `jugadoresFrecuentes(rondas, teeDeHoy)`; `jugadoresSinIndice(...)` exportada, con `problemaDeIndices` reescrita sobre ella; `fetchYaCreoUnaRonda(userId)` expuesta como `yaCreoUnaRonda: boolean \| null` | Unit de cada una; los tests de `validarNuevaRonda` no cambian | Nada de UI | Alto |
| **3. Interruptor y navegación** | Migración, endpoints, botón de admin, hooks de pantalla y de vista, cáscara vacía de `NuevaRondaDosPasos` | Unit del reductor de navegación; unit de falla cerrada; test de RLS | En `apagado` el árbol renderizado es idéntico al de hoy | Medio |
| **4. Paso 1** | `PasoCancha` y vistas `cancha`, `mas`, `timba`, `skins`, fecha y salida | e2e `nueva-ronda-paso1.spec.ts` con `?pantalla=dos-pasos` | Se llega al paso 2 con cualquier formato | Medio |
| **5. Paso 2 jugadores** | Lista, avisos, agregar múltiple, ficha con teclado numérico y «Plus», «Tarjeta», ventaja de Match Play | Unit de ficha; e2e crea Stroke Play Neto con 3 y Match Play con 2, y compara el cuerpo del `POST` con el de la clásica | Mismo cuerpo que la clásica con los mismos datos | Alto |
| **6. Paso 2 equipos y juegos** | Scramble, Best Ball, Foursome, solo equipos, parejas de Timba, aviso de Skins | Portar los 3 casos de Scramble de `scorer-nueva-wizard` (R4794T incluido) | Todo formato de `KNOWN_FORMAT_KEYS` creable | Alto |
| **7. Entrada y cierre** | Entrada del repetidor, sublíneas de ayuda, embudo, caminata al azar, capturas | Sección 5 | Interruptor en `a_pedido` en prod | Medio |

El paso a `todos` lo hace Juanjo con el botón, después de comparar el embudo. Borrar la clásica es otro plan.

**Regla de entrada del repetidor.** `queSePrecarga` no cambia.

- Precarga `{ronda}` con cancha cargada: entra al paso 2.
- Precarga `{cancha}` o ninguna: paso 1.
- Si la última ronda era Timba o Skins: paso 1. La precarga no trae juegos con plata y caería en Stroke Play sin aviso.
- El paso 2 muestra arriba un resumen tocable (cancha, formato, Score, fecha) que vuelve al paso 1.

**Embudo.** Se agrega `nueva_ronda_paso_2_abierto` (una vez por visita) y la propiedad `variante` en `nueva_ronda_abierta`. Sin ellas no se puede comparar contra la línea base recién medida. El paso nuevo es ruido para el feed de admin: sumarlo a `RUIDO_DEL_FEED` (`src/app/api/admin/feed/ruido.ts`).

## 4. Riesgos de golf y datos

1. **Avisos de índice con el formato equivocado.** Con Timba o Skins, `form.formato` es `stroke_play`, pero el validador recibe `personalizado` o `skins`, donde nadie puede ir sin índice (`validar-nueva-ronda.ts`, `admiteJugadorSinIndice`). La vista debe pasar `formatoQueViaja(...)`. Test: Skins con un jugador sin índice dice «Falta el índice de X», nunca «juega gross».
2. **Carrera al agregar varios.** `agregarRival` lee `rivales` del cierre; tres llamadas en un tick dejan uno. Test: `agregarRivales` con 3 agrega 3, respeta `maxRivales` (Match Play: 1) y llena primero la fila en blanco.
3. **Manejadores acoplados** (`page.tsx`, elegir formato, Timba y Skins). Test por manejador en `useNuevaRonda.test.ts`: Skins sobre Gross termina en Neto, con `anotaPorTodos` y Timba suelta.
4. **Tee heredado.** Un varón con cuenta no hereda Rojo (`teeDelRival` null, «Falta un tee»), y `cambiarTeeDelCreador` fija antes los tees heredados. La selección múltiple pasa por `vincular()` o su equivalente: el tee recordado solo vale si existe para el género. Test: creador dama en Rojo agrega un varón recordado y el pie pide tee.
5. **HCP a mano al cambiar de persona.** Elegir otra persona en una fila limpia `hcpManual` y `telefono`. Test en la ficha nueva.
6. **HCP visible a 18.** La caja usa `hcpVisibleDe`, nunca `golpesDe`. Test con ronda de 9.
7. **Quién anota en solo equipos.** Obligatorio y sin preselección con 2 o más equipos. Test: el CTA queda bloqueado hasta elegir.
8. **Doble creación.** `inert` más la guarda `if (creando) return` de `useCrearRonda`. e2e: doble toque al CTA produce un solo `POST`.
9. **Precarga.** Regresión D de `crear-ronda-toques.spec.ts`, repetida en la variante nueva.
10. **«HCP del equipo».** Hoy la pantalla no lo calcula. Si se muestra, sale de `handicapDeEquipo` (`src/golf/formats/team-handicap.ts`) con HCP de cancha sin redondear, y un test de paridad contra lo que graba el servidor.

Los números de línea son aproximados: confirmarlos al abrir cada archivo.

## 5. Plan de pruebas

- **Unit:** los de las etapas 1 a 3, más `embudo-de-nueva-ronda` con el evento nuevo.
- **e2e:** los specs actuales quedan intactos con `?pantalla=clasica`. Specs nuevos por etapa con `?pantalla=dos-pasos`; la base de pruebas va en `a_pedido`.
- **Presupuesto de toques:** techo propio para la variante nueva en `crear-ronda-toques`.
- **Atrás y recarga:** atrás desde `ficha` → `agregar` → `paso2` → `paso1` conserva cancha y jugadores; atrás con hoja abierta solo la cierra; recargar en `?vista=agregar` vuelve a la entrada con la URL limpia.
- **Caminata al azar:** portar `mono.cjs` (misma carpeta del prototipo) a `e2e/nueva-ronda-caminata.spec.ts`. Semilla fija, iPhone SE y Pixel 7, 1.500 toques sobre botones e inputs visibles, con el `POST` de creación interceptado para no ensuciar la base. Mismos chequeos: errores JS, vista sin salida, blancos menores de 44 px, desborde horizontal, textos `NaN|undefined|null|Infinity`, toques sin efecto.
- **Capturas:** 390 px claro y oscuro de cada vista, 320 px, y fuente al 130 % (el paso 1 puede desplazarse, el CTA no se tapa).
- **Antes de cada push:** `npm run verify` y `/pre-push`.

## 6. Decisiones

Resueltas por el hilo principal (se informan a Juanjo; ninguna quita algo que hoy exista):

- «Cómo se juega»: el enlace aparece solo donde hoy hay guía.
- Hoja «HCP del equipo» en Scramble: va al final de la etapa 6 y se corta si la paridad con el servidor no cierra.
- Repetidor cuya última ronda fue Timba o Skins: entra al paso 1, para que vea que el juego no viene cargado.
- Best Ball y Foursome usan los grupos de Scramble.
- Solo equipos no preselecciona quién anota.
- «Has jugado con» lee 30 rondas. Verificar antes que `RondasRecientes` recorte su propia lista.
- Bajadas de ayuda bajo formato y Score: solo mientras `yaCreoUnaRonda` sea `false`; con `null` (sin leer) no se muestran.

## 7. Lecciones del prototipo que la app debe cumplir

- El índice de un jugador con cuenta se puede editar para esa ronda.
- Neto no se crea sin los índices que exige `problemaDeIndices`; el botón dice qué falta.
- Mientras se crea la ronda no se aceptan otros toques.
- Campos numéricos solo aceptan números; índice entre +10 y 54.
- Un equipo sin nombre no deja crear.
- Las pruebas guiadas no bastan: el error de «Crear» lo encontró la caminata al azar.
