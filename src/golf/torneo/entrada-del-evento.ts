// La portada del «Torneo dos formatos» (/evento/[slug]) como entrada única por link (LB Open 10-dic-2026): el mismo
// link de WhatsApp le muestra a cada uno lo suyo, sin que nadie elija su nombre.
//  - Espectador (anónimo, o con sesión sin rol): antes del juego, la ficha (inscribirse); con el torneo en juego,
//    «Ver en vivo».
//  - Anotador: «Anotar <grupo>» directo a su tarjeta; las tarjetas que el scorer abre en UNA pantalla (su salida,
//    `pantallasDeLasTarjetas`) son un solo botón: «Anotar Match 3 y 4». Quién anota lo decide la tarjeta (`anotaLaRonda`); acá llegan ya
//    filtradas por esa regla (`fetchTarjetasQueAnoto`), nunca se vuelve a decidir.
//  - Organizador: además «Panel de <torneo>».
// Reglas puras; los datos los arma `src/app/evento/[slug]/page.tsx`.

import { EVENT_ROUTE_PREFIX } from '@/lib/rutas'
import { botonAbierto } from './dos-formatos'
import { tarjetaQueLeToca, tarjetasAnotablesDelEvento } from './tarjetas-anotables-del-evento'
import { estadoDelTorneo, torneoAceptaScores, torneoEnVivo, FINALIZADO_STATUSES, type EstadoDelTorneo } from '../tournament-live-status'

/** Una pantalla del scorer que anota quien mira la portada (una tarjeta, o las de su salida), con su ruta. */
export interface TarjetaQueAnotaEnElEvento {
  torneoSlug: string
  /** Los grupos de la pantalla en orden de salida («Match 3», «Match 4»); null si un grupo no tiene nombre. */
  grupos: ReadonlyArray<string | null>
  /** El scorer de la primera tarjeta de la pantalla. */
  href: string
}

export interface TorneoDeLaEntrada {
  slug: string
  name: string
  status: string | null
  date_start: string | null
  date_end?: string | null
}

export interface AccionDeLaEntrada {
  href: string
  etiqueta: string
}

export interface EntradaDelTorneo {
  estado: EstadoDelTorneo
  /** Iniciado y público (`torneoAceptaScores`): ya tiene tarjetas que anotar, aunque la fecha sea mañana. */
  iniciado: boolean
  /** Antes del juego la tarjeta entera lleva a la ficha; null = en juego o terminado (lleva al en vivo) o borrador (cerrada). */
  ficha: string | null
  /** «Anotar <grupo>»: la acción principal de quien anota una tarjeta de este torneo. */
  anotar: AccionDeLaEntrada[]
  /** «Ver en vivo» con el torneo en juego: la tarjeta entera de la portada lleva ahí. */
  verEnVivo: AccionDeLaEntrada | null
  /**
   * «Ver resultado» con el torneo terminado: la tarjeta lleva al en vivo, que queda como la tabla final (y, en la copa,
   * muestra el marcador final). Nunca junto a `verEnVivo`.
   */
  resultado: AccionDeLaEntrada | null
  /** «Panel de <torneo>», solo para quien puede abrir el panel (dueño o admin: `tournament.view`). */
  panel: AccionDeLaEntrada | null
}

export const ETIQUETA_VER_EN_VIVO = 'Ver en vivo'
export const ETIQUETA_VER_RESULTADO = 'Ver resultado'

/** Rótulo de la tarjeta (y su plegable) que une un torneo suelto con otro en un evento. Lo cita el aviso de separar. */
export const TITULO_UNIR_EN_EVENTO = 'Unir a otro torneo en un evento'
/** «Panel de Padre-Hijo»: el nombre dice de qué torneo es (el link va bajo la tarjeta, no dentro). */
export function etiquetaPanel(nombreDelTorneo: string): string {
  return `Panel de ${nombreDelTorneo.trim()}`
}

/** «A y B», «A, B y C». */
function enumerar(partes: readonly string[]): string {
  return partes.length <= 1 ? (partes[0] ?? '') : `${partes.slice(0, -1).join(', ')} y ${partes[partes.length - 1]}`
}

/**
 * «Anotar Match 2». Una pantalla con varias tarjetas: lo común una vez («Anotar Match 3 y 4»); si los nombres no
 * comparten la primera palabra, enteros («Anotar P1 Lamarca y P2 Undurraga»). Sin nombre de grupo, «Anotar tu
 * tarjeta» (o «Anotar tus tarjetas»).
 */
export function etiquetaAnotar(grupo: string | null | undefined | ReadonlyArray<string | null>): string {
  const lista = typeof grupo === 'string' || grupo == null ? [grupo] : grupo
  const nombres = lista.map(g => g?.trim().replace(/\s+/g, ' ') ?? '')
  if (nombres.length <= 1) return nombres[0] ? `Anotar ${nombres[0]}` : 'Anotar tu tarjeta'
  if (nombres.some(n => !n)) return 'Anotar tus tarjetas'
  const palabras = nombres.map(n => n.split(' '))
  const comun: string[] = []
  for (let i = 0; palabras.every(p => p.length > i + 1 && p[i] === palabras[0][i]); i++) comun.push(palabras[0][i])
  if (comun.length === 0) return `Anotar ${enumerar(nombres)}`
  return `Anotar ${comun.join(' ')} ${enumerar(palabras.map(p => p.slice(comun.length).join(' ')))}`
}

/**
 * «Ver en vivo» de la ficha pública (`/torneo/<slug>`): con el torneo iniciado (`torneoAceptaScores`, aunque la fecha
 * diga mañana) o ya cerrado (el en vivo queda como la tabla final). Borrador o con inscripciones abiertas: null.
 */
export function verEnVivoDeLaFicha(torneo: { slug: string; status: string | null }): AccionDeLaEntrada | null {
  const status = torneo.status ?? ''
  if (!torneoAceptaScores(status) && !FINALIZADO_STATUSES.has(status)) return null
  return { href: rutaEnVivoDelTorneo(torneo.slug), etiqueta: ETIQUETA_VER_EN_VIVO }
}

export function rutaEnVivoDelTorneo(slug: string): string {
  return `/torneo/${encodeURIComponent(slug)}/en-vivo`
}

/** La ficha del torneo: antes del juego, inscribirse y ver las salidas. */
export function rutaDeLaFichaDelTorneo(slug: string): string {
  return `/torneo/${encodeURIComponent(slug)}`
}

/** El parámetro de la URL del panel del organizador que guarda la pestaña (`?paso=preparar`, …). */
export const PARAMETRO_PESTANA_DEL_PANEL = 'paso'

/** El panel del torneo; con `pestana`, abierto en esa pestaña. */
/**
 * El «volver» de cada pantalla del organizador que cuelga del panel (salida, editar, scoring): dice adónde va y va
 * siempre ahí, nunca al dashboard personal ni a un «Volver» sin destino (revisión de navegación LB Open, 7-dic).
 */
export const TEXTO_VOLVER_AL_PANEL = '← Panel del torneo'

/** El nombre de la acción que pasa un borrador a abierto: el botón de la barra, la tarjeta del panel, la ficha y los avisos que la nombran. */
export const TEXTO_ABRIR_INSCRIPCIONES = 'Abrir inscripciones'

/** El aviso de un borrador que remite al botón de la barra del panel. */
export const TOCA_ABRIR_INSCRIPCIONES = `Toca «${TEXTO_ABRIR_INSCRIPCIONES}» abajo.`

/** El `id` del hándicap de juego en «Editar torneo»: la fila del panel lleva directo ahí. */
export const ANCLA_HCP_DE_JUEGO = 'editar-hcp-pct'

/** «Editar torneo» (`/organizador/[slug]/editar`), opcionalmente en una sección (`#ancla`). */
export function rutaEditarTorneo(slug: string, ancla?: string): string {
  const base = `/organizador/${encodeURIComponent(slug)}/editar`
  return ancla ? `${base}#${ancla}` : base
}

export function rutaPanelDelTorneo(slug: string, pestana?: string): string {
  const base = `/organizador/${encodeURIComponent(slug)}/jugadores`
  return pestana ? `${base}?${PARAMETRO_PESTANA_DEL_PANEL}=${encodeURIComponent(pestana)}` : base
}

/**
 * Lo que la portada le ofrece a quien la mira en un torneo, con o sin sesión (el que no anota ve lo mismo que el
 * anónimo). «En juego» es `torneoEnVivo`: basta con que esté iniciado, aunque la fecha diga mañana (la prueba en la
 * mesa la víspera). Una tarjeta que anota manda sobre el estado de pantalla: si la tarjeta sigue en curso, el anotador
 * la encuentra aunque la fecha ya diga «Finalizado» (el servidor decide con el status escrito, no con la fecha); con el
 * torneo cerrado (status), no se ofrece anotar.
 * Terminado, la tarjeta lleva al resultado (el en vivo final), no a la ficha de inscripción.
 */
export function entradaDelTorneo(
  torneo: TorneoDeLaEntrada,
  ahora: Date,
  userId: string | null,
  tarjetas: ReadonlyArray<TarjetaQueAnotaEnElEvento>,
  abreElPanel: boolean,
): EntradaDelTorneo {
  const estado = estadoDelTorneo(torneo, ahora)
  const publico = botonAbierto(torneo)
  // Las tarjetas de ESTE torneo que se pueden anotar (`tarjetasAnotablesDelEvento`, la regla canónica): con
  // ?portada=1, una tarjeta que quedó «en curso» en un torneo ya cerrado no ofrece anotar, lleva al resultado.
  const anotar = userId
    ? tarjetasAnotablesDelEvento(tarjetas, [torneo]).map(t => ({ href: t.href, etiqueta: etiquetaAnotar(t.grupos) }))
    : []
  const enJuego = publico && (torneoEnVivo(torneo.status, torneo.date_start, torneo.date_end, ahora) || anotar.length > 0)
  const terminado = publico && !enJuego && estado === 'finalizado'
  return {
    estado,
    iniciado: publico && torneoAceptaScores(torneo.status),
    ficha: publico && !enJuego && !terminado ? rutaDeLaFichaDelTorneo(torneo.slug) : null,
    anotar,
    verEnVivo: enJuego ? { href: rutaEnVivoDelTorneo(torneo.slug), etiqueta: ETIQUETA_VER_EN_VIVO } : null,
    resultado: terminado ? { href: rutaEnVivoDelTorneo(torneo.slug), etiqueta: ETIQUETA_VER_RESULTADO } : null,
    panel: userId && abreElPanel ? { href: rutaPanelDelTorneo(torneo.slug), etiqueta: etiquetaPanel(torneo.name) } : null,
  }
}

/** `?portada=1`: ver la portada aunque se anote (el organizador que la revisa); sin él, el anotador va directo. */
export const PARAMETRO_VER_PORTADA = 'portada'

/**
 * Adónde va DIRECTO el anotador que abre el link del evento: a su única pantalla del scorer en curso, sin tocar nada
 * (Juanjo 4-dic: el mismo link para todos, cero toques para quien anota). Con dos pantallas en curso (raro: anota en
 * los dos torneos a la vez) no se adivina: la portada le muestra un botón por pantalla. null = mostrar la portada.
 */
export function destinoDirectoDelAnotador(
  tarjetas: ReadonlyArray<TarjetaQueAnotaEnElEvento>,
  pideLaPortada: boolean,
  torneos: ReadonlyArray<Pick<TorneoDeLaEntrada, 'slug' | 'status'>>,
): string | null {
  if (pideLaPortada) return null
  // La regla canónica (`tarjetasAnotablesDelEvento` + `tarjetaQueLeToca`, la misma del en vivo tras finalizar): solo
  // cuentan las tarjetas de un torneo que todavía acepta golpes (una que quedó «en curso» en un torneo cerrado no
  // secuestra el link), y desde el link no se mira ningún torneo (null): con dos, la portada.
  const toca = tarjetaQueLeToca(tarjetasAnotablesDelEvento(tarjetas, torneos), null)
  return toca.tipo === 'una' ? toca.tarjeta.href : null
}

/**
 * ¿Se le ofrece «¿Anotas? Ingresa» (entrar) a quien no tiene sesión? Con algún torneo en juego o ya iniciado (el
 * organizador puede iniciarlo la víspera: las tarjetas ya existen aunque la fecha diga «Por jugar»). Antes de iniciar
 * no hay tarjeta que anotar (la arma el inicio) y entrar no le mostraría nada nuevo.
 */
export function ofrecerEntrarParaAnotar(
  userId: string | null,
  entradas: ReadonlyArray<Pick<EntradaDelTorneo, 'verEnVivo' | 'iniciado'>>,
): boolean {
  return !userId && entradas.some(e => e.verEnVivo != null || e.iniciado)
}

/** `?anotar=1`: quien abre la portada viene de «¿Anotas? Ingresa» (entró para anotar). */
export const PARAMETRO_VINO_A_ANOTAR = 'anotar'

/** La portada del evento: el link que se comparte. Fuente única de la ruta. */
export function rutaDelEvento(slugDelEvento: string): string {
  return `${EVENT_ROUTE_PREFIX}${slugDelEvento}`
}

/**
 * El panel del evento para el organizador (`/organizador/evento/<slug>`): los dos torneos juntos, cada uno con su estado y
 * su próximo paso (Juanjo 9-dic: «nunca he podido ver el panel del evento»). Fuente única de la ruta.
 */
export function rutaPanelDelEvento(slugDelEvento: string): string {
  return `/organizador/evento/${encodeURIComponent(slugDelEvento)}`
}

/** Donde el organizador cambia la foto del evento (galería o la suya). */
export function rutaDeLaFotoDelEvento(slugDelEvento: string): string {
  return `${rutaPanelDelEvento(slugDelEvento)}/foto`
}

/** El «volver» del panel de un torneo que es parte de un evento: al panel del evento, no a Mis torneos. */
export const TEXTO_VOLVER_AL_PANEL_DEL_EVENTO = 'Panel del evento'

/** Un «volver» de arriba de un panel: adónde y qué dice. */
export interface VolverDelPanel {
  href: string
  texto: string
}

/** «← Mis torneos»: el volver del panel del evento y del panel de un torneo suelto. Fuente única de ruta y texto. */
export const VOLVER_A_MIS_TORNEOS: VolverDelPanel = { href: '/organizador', texto: 'Mis torneos' }

/** El volver del panel de un torneo: al panel de su evento si es parte de uno (`slugDelEvento`), si no a Mis torneos. */
export function volverDelPanelDelTorneo(slugDelEvento: string | null | undefined): VolverDelPanel {
  return slugDelEvento ? { href: rutaPanelDelEvento(slugDelEvento), texto: TEXTO_VOLVER_AL_PANEL_DEL_EVENTO } : VOLVER_A_MIS_TORNEOS
}

/** `?iniciar=1`: el panel del torneo se abre con la hoja «Revisar e iniciar» a la vista (viene de «Iniciar» del evento). */
export const PARAMETRO_ABRIR_INICIO = 'iniciar'

/** El panel del torneo con la hoja de inicio abierta: el mismo flujo de siempre, sin un segundo camino para iniciar. */
export function rutaParaIniciarElTorneo(slug: string): string {
  return `${rutaPanelDelTorneo(slug, 'preparar')}&${PARAMETRO_ABRIR_INICIO}=1`
}

/** La portada para quien la organiza (Mis Torneos, Mi Golf, el panel): la ve aunque también anote una tarjeta. */
export function rutaDeLaPortadaParaRevisar(slugDelEvento: string): string {
  return `${rutaDelEvento(slugDelEvento)}?${PARAMETRO_VER_PORTADA}=1`
}

/** Adónde vuelve quien toca «¿Anotas? Ingresa» después de entrar: la portada, que sabe que vino a anotar. */
export function rutaParaEntrarAAnotar(slugDelEvento: string): string {
  return `${rutaDelEvento(slugDelEvento)}?${PARAMETRO_VINO_A_ANOTAR}=1`
}

/**
 * Qué se le dice a quien tocó «¿Anotas? Ingresa», entró y su cuenta no anota ninguna tarjeta en curso del evento. Sin
 * aviso la portada vuelve igual que antes de entrar, sin «¿Anotas? Ingresa» y sin «Anotar»: un callejón sin salida en el
 * tee del 1 (LB-29).
 *  - `todavia`: algún torneo del evento aún no se inicia (el Padre-Hijo mientras se juega el Ryder). Su tarjeta nace
 *    al iniciarlo: decirle «no anotas» sería falso y mandaría a todos los anotadores donde el organizador.
 *  - `no_anota`: todo lo que falta ya está iniciado y su cuenta no anota nada (no lo asignaron o entró con otra cuenta).
 *  - null: no vino a anotar, no tiene sesión, anota algo, es el organizador (tiene su panel) o ya no queda nada por
 *    jugar (el evento terminó).
 */
export type AvisoAlQueVinoAAnotar =
  /** `torneo`: el único por iniciar (null si son varios). `enJuego`: el ya iniciado en que tampoco anota, si hay. */
  | { tipo: 'todavia'; torneo: string | null; enJuego: string | null }
  | { tipo: 'no_anota' }
  | null

export function avisoAlQueVinoAAnotar(
  vinoAAnotar: boolean,
  userId: string | null,
  tarjetas: ReadonlyArray<TarjetaQueAnotaEnElEvento>,
  torneos: ReadonlyArray<{
    nombre: string
    slug: string
    status: string | null
    entrada: Pick<EntradaDelTorneo, 'estado' | 'iniciado' | 'panel'>
  }>,
): AvisoAlQueVinoAAnotar {
  // Cuentan solo las tarjetas anotables (`tarjetasAnotablesDelEvento`): una que quedó «en curso» en un torneo cerrado
  // no la saca del aviso (si no, ni «Anotar» ni aviso: el callejón de LB-29 otra vez).
  if (!vinoAAnotar || userId == null || tarjetasAnotablesDelEvento(tarjetas, torneos).length > 0) return null
  if (torneos.some(t => t.entrada.panel != null)) return null
  const porIniciar = torneos.filter(t => !t.entrada.iniciado && (t.entrada.estado === 'por_jugar' || t.entrada.estado === 'borrador'))
  const enJuego = torneos.find(t => t.entrada.iniciado)?.nombre ?? null
  // Con uno en juego y otro por iniciar (el Ryder mientras espera el Padre-Hijo) se le dicen las dos cosas: si anota el
  // que está en juego, que vaya donde el organizador; si anota el que falta, que su tarjeta aparece al iniciarlo.
  if (porIniciar.length > 0) return { tipo: 'todavia', torneo: porIniciar.length === 1 ? porIniciar[0].nombre : null, enJuego }
  return enJuego ? { tipo: 'no_anota' } : null
}
