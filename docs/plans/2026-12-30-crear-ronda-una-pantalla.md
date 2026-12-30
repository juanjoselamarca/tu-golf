# Crear ronda libre en una pantalla (b14 + b15 + b16, aprobado por Juanjo el 30-dic-2026)

Bocetos: `~/.gstack/projects/juanjoselamarca-tu-golf/designs/ronda-libre-20261225/boceto-14/15/16.png`.
Decisiones de producto: memoria `project_crear_ronda_rediseno.md`.

## Objetivo

Hoy: asistente de 4 pasos (Cancha → Formato → Jugadores → Confirmar) + pantalla «Ronda creada».
Después: **una sola pantalla**. Lo que no aplica a la ronda no aparece, y el CTA dice «Ir al hoyo N».
Toques medidos por `e2e/crear-ronda-toques.spec.ts` (bajan los TECHO).

## Lo que NO cambia (la lógica se reusa entera)

`useFormularioDeRonda`, `useCrearRonda` (payload y validación con la misma función que la API), `useSetupDeCancha`,
`useHandicapDeCancha`, `useTeesCoherentes`, `useTimbaDeLaRonda`, `useSkinsDeLaRonda`, `useEquiposDeClub`,
`useRepetirRonda`, `usePermisoDeJuego`, `formaDeLaRonda`. API y BD sin cambios. **Sin migraciones.**
El paso (`form.paso`, `volverDeEtapa`, Stepper) se elimina del form y de la página.

## Pantalla, de arriba abajo

1. **Encabezado.** ← · «Nueva ronda» (Playfair, escala DESIGN.md §4) · fila del club: logo + nombre oficial
   FedeGolf + «Cambiar» (abre el `CourseSelector` compartido con crear torneo, en hoja). Sin club → «Elige dónde
   juegan» y la hoja abre sola con los clubes más jugados y su logo.
2. **Hoyos.** 18 · 9. Con 9 en cancha de 18: «1ª vuelta (1 al 9)» / «2ª vuelta (10 al 18)» (`form.mitad`).
   Cancha de 27 (multi-recorrido): fila «Recorrido» con los nueves; se eligen en orden (2 para 18, 1 para 9)
   (`SelectorRecorridos` reestilizado). **Salida simultánea** (nunca «shotgun» en copy): línea
   «Empiezan en el hoyo N · Cambiar» solo con 18; abre hoja con la grilla de hoyos (`form.shotgun/hoyoShotgun`).
3. **Juego.** Chips Stroke play · Match play (2 jug.) · Scramble (2 a 4 jug.) · Más (N juegos). «Más» despliega
   en la misma pantalla Stableford, Best ball, Foursome, Timba libre y Skins («Menos juegos»). Timba/Skins con su
   candado de permiso como hoy. El juego elegido que está en «Más» deja «Más» abierto.
4. **Hándicap.** Neto (con hándicap) / Gross (golpes reales); candado Pro como hoy (`netoBloqueado`).
5. **Jugadores.** Encabezado «JUGADORES» y, en neto, «HCP» a la derecha.
   - Fila del creador + filas de rivales + **un campo vacío «Jugador N»** mientras el formato admita más
     (`maxRivales`). Teclado: «Siguiente» pasa al siguiente campo.
   - Al escribir (≥2 letras): sugerencias = invitados recordados de `rondasRecientes` (con su índice y tee de la
     última vez) + cuentas (`/api/profiles/search`). Un toque las carga.
   - Invitado cuyo nombre calza exacto con una cuenta: línea «¿Es <Nombre>? · Sí, es él» que lo vincula.
   - **Gross:** solo nombre (sin tee ni HCP; decisión Juanjo 29-dic).
   - **Neto:** pastilla del tee (toca → elige tee) + cuadro HCP del motor (`hcpVisibleDe`, a 18 hoyos siempre:
     regla `feedback_hcp_visible_siempre_a_18`). Invitado sin índice: cuadro punteado «Índice», y la ronda no parte
     («Falta el índice de Diego»). Tocar el cuadro → hoja: «Su índice» (índice + tee) o «HCP a mano»; con índice,
     la fórmula WHS con los datos de la cancha (índice × slope ÷ 113 + (rating − par)).
   - **HCP a mano** (solo esta ronda): se guarda como `hcpManual` en el jugador del form; al enviar se convierte al
     índice exacto con la inversa canónica (`indiceQueDaElHandicap` con la MISMA ida que muestra el cuadro), patrón
     ya usado en torneos (`hcp-visible-del-inscrito.ts`). Al cambiar tee/hoyos se re-deriva el índice: el HCP
     escrito queda fijo. Sin inversa posible → problema que bloquea, con texto.
   - Formatos de equipo: equipos armados parejos (`EquiposDeLaRonda`, como hoy) con «Cambiar». Scramble: los
     controles de `EquiposDeClub` (solo equipos / hcp del club) y «¿Anotar drives?» como hoy.
6. **Lo propio del juego**, junto al CTA: Match play → `DiferenciaDeHandicap`; Timba → chips de plantillas +
   frase con valores editables + «Más reglas» + parejas (hoy en Confirmar); Skins → pozo por jugador (sin control
   de % de hándicap: 100 % siempre, se fija `hcpPct: 100`).
7. **¿Quién anota?** desde 2 jugadores y si el formato lo pregunta: «Yo, por todos» (preseleccionado) / «Cada uno
   en su celular».
8. **Fecha**: línea discreta «Se juega hoy · Cambiar» (2/97 rondas usaron otra fecha; no se quita la capacidad).
9. **CTA fijo abajo**: si hay problema, el CTA deshabilitado lo dice («Falta el índice de Diego»); si no,
   «Ir al hoyo N» (N real: 1, 10 o el de salida simultánea). Al crear: si anota uno → directo al scorer de grupo;
   si «cada uno» → `PantallaCompartir` (hay que pasar el código).

## Viene armada

Al abrir: club + hoyos/vuelta/recorrido + juego + hándicap de la última ronda (hoy solo precarga el club). Los
jugadores NO se precargan (19 % repite grupo): aparecen como sugerencias. Repetir completo desde
`RondasRecientes` se mantiene bajo la lista? → se reemplaza por esta precarga + sugerencias (decidir en plan).

## Archivos

- `page.tsx` → solo arma hooks y renderiza `components/PantallaNuevaRonda.tsx` (o similar) + `PantallaCompartir`.
- Nuevos en `components/`: `EncabezadoDelClub`, `SeccionHoyos` (incluye recorrido y salida simultánea),
  `SeccionJuego`, `SeccionHandicap`, `ListaDeJugadores` + `FilaDeJugador` + `HojaDelHandicap` +
  `SugerenciasDeJugador`, `CtaDeLaRonda`, `Hoja` (bottom sheet accesible: foco, Escape, aria-modal).
- Lógica nueva → hooks con test: `useSugerenciasDeJugador` (recordados + cuentas + duplicado), `hcpManual` en
  `useFormularioDeRonda` + `indiceParaHcp` en `useHandicapDeCancha`, `textoDelCta` (puro), precarga de la última ronda.
- Se borran: `PasoCancha`, `PasoFormato`, `PasoJugadores`, `PasoConfirmar`, `TarjetaDeRival`, `TarjetaDelCreador`,
  `SelectorHoyos`, `PartidaShotgun`, Stepper del flujo (si nadie más lo usa, queda), `volverDeEtapa`.
- Tests: unitarios de cada hook/puro; e2e `crear-ronda-toques.spec.ts` y los e2e existentes de nueva ronda
  actualizados; capturas 390 px de los 8 flujos de b16.

## Riesgos

- Formatos de equipo: el reparto en equipos depende de rivales por ID (no posición). El campo vacío «Jugador N»
  es un rival en blanco: no debe viajar ni validarse (`filasSinNombre`) — reusar esa regla.
- `rivalesEnJuego` = [] en «cada uno en su celular»: los nombres escritos no viajan. Con una sola pantalla la
  pregunta queda DEBAJO de los nombres: mantener el comportamiento y que se vea claro.
- Repetir Skins espera el permiso: la precarga hereda esa lógica (`useRepetirRonda`).
- Toda la UI con tokens de color (tri-state), objetivos ≥44 px, sin letras fuera de escala.

## Cómo quedó (30-dic-2026)

Construido en `chore/ronda-libre-toques-claude`. Diferencias con el plan, decididas al construir:

- Componentes en `components/pantalla/` (`CabeceraDeLaCancha`, `SeccionHoyos`, `SeccionJuego`, `SeccionHandicap`,
  `ListaDeJugadores` + `FilaDeJugador` + `HojaDelHandicap`, `SeccionEquipos`, `LineaDeFecha`, `PieDeLaRonda`,
  `SoloEquiposDeClub`); `page.tsx` arma los hooks y las secciones, sin pantalla intermedia.
- Se quedan `TarjetaDeRival` y `SelectorDeTeeDelJugador`: los usa «Editar Skins» de la ronda en juego.
- «Tus últimas rondas» (repetir) se queda, sobre el buscador de la cancha: se leen 10 rondas para recordar
  invitados y se muestran 3.
- Abre con la última ronda (`queSePrecarga`): la ronda entera si la cancha recordada es la misma (o no hay), solo la
  cancha si la recordada es otra. Se decide cuando ya llegó todo lo del creador; mientras, la tarjeta del club se ve
  vacía (antes el buscador aparecía un instante y la cancha recordada pisaba a la última ronda: test e2e «D»).
- Invitado sin índice en neto juega gross («Sin índice juega gross.»). HCP a mano solo entero.
- Fecha = línea «Se juega hoy · Cambiar» con hoja de −7 a +1 días.
- Toques medidos (e2e `crear-ronda-toques`, cuenta sin índice): A solo 9 → 3, B con tres amigos 15 → 6, C repetir
  8 → 5.

Tras la primera vuelta de revisión (3 revisores Opus, noche del 30-dic):

- Cancha de 27 o 36 vuelve al boceto 14: «18 · 9» siempre primero y «Recorrido» con los nueves, tocados en el orden
  en que se juegan (el primero es el 1 al 9). La primera versión ofrecía pares sin orden y sin 9 hoyos.
  Reglas en `src/golf/ronda-libre/forma-de-la-ronda.ts` (`recorridosDeLaRonda`, `tocarNueve`, `completarNueves`);
  con un nueve pendiente la ronda no se crea («Falta un nueve»).
- El HCP a mano cuenta solo en neto (`hcpManualDeLaRonda`). Volver a «HCP a mano» en la hoja vuelve a mandar lo escrito.
- HCP a mano y WHS: el índice que lo produce se guarda como el declarado de la ronda, y el tope WHS usa el declarado
  (`indiceParaTope`: «el que el jugador usó ese día»). Es la misma regla de antes, cuando el creador escribía su
  índice a mano. Separar «HCP de juego» de «índice para el historial» pide una columna nueva: es decisión de producto.
- La pantalla queda usable a los 5 s aunque una lectura no vuelva (`PLAZO_PARA_CARGAR_MS`).
- El pie deja el espacio de lo que sobresale el botón «Jugar» de la barra (`--bottom-nav-overhang`, con canario).
- Sugerencias de jugador con teclado (↑/↓/Enter/Esc, `aria-activedescendant`).

### Tras la segunda vuelta

- Un 9 en una cancha de recorridos ofrece solo tees de una combinación que incluye ese nueve, uno por color
  (`teesDeLosRecorridos`); antes podía quedar el tee de otro nueve. El rating de ese 9 ya era el del recorrido hijo.
- Repetir o precargar una ronda trae sus nueves (`nuevesAlLlegar`), no los dos primeros del catálogo.
- Tras Esc, seguir escribiendo vuelve a abrir las sugerencias.
- HCP a mano de un rival con cuenta: ya se podía en el flujo anterior (índice editable aunque estuviera vinculado). Toca
  su tope WHS solo si ese rival guarda la tarjeta en su historial; entra en la misma decisión de producto de arriba.
