// src/app/torneo/[slug]/en-vivo/formats/llave/llave-texto.ts
//
// Qué muestra la llave de match play del en vivo (PR 5b, variante A aprobada el 22-dic: pestañas por ronda). Puro, sin
// React. Todo sale del payload (`TorneoEnVivo.llave`, `llave-en-vivo.ts`): estado, marcador, líder, hoyos y resultado
// vienen del motor; acá solo se decide cómo se dicen. La estructura del cuadro (adónde pasa el ganador, de qué cruces
// sale un lado por definir) es la de `src/golf/torneo/llave.ts` (`siguienteCruce`).
//
// Reglas de presentación (instrucciones de Juanjo al aprobar):
//  - Los dos jugadores de un cruce se tratan igual: el que va arriba o ganó se distingue con el peso del nombre en su
//    lado, nunca con una caja de fondo en un solo lado.
//  - AS sin ganador (`por_cerrar` con `lider: null`, o `sin_terminar`): «Decide el comité», NUNCA «ganó» (D1).
//  - Cada texto se gana su lugar: sin «Terminado» bajo un 4&2, sin «Pasa a Cuartos» en el bye.

import { siguienteCruce, type DecisionDelCruce } from '@/golf/torneo/llave'
import { nombreConInicial } from '@/lib/iniciales'
import type { CruceEnVivo, LlaveEnVivo, RondaDeLaLlaveEnVivo } from '@/lib/data/tournaments/llave-en-vivo'
import type { HoyoDelMatchEnVivo } from '@/lib/data/tournaments/match-en-vivo'
import { matchDeCopaTerminado } from '@/golf/formats/copa-match-play'
import { hoyosEnEspejo } from '../copa-texto'

/** Un lado de la fila: un jugador, el que sale de los cruces anteriores, o nada (el lado vacío de un bye). */
export type LadoDeLaFila =
  | { tipo: 'jugador'; nombre: string; siembra: number }
  | { tipo: 'por_definir'; texto: string }
  | { tipo: 'vacio' }

/** El centro de la fila: lo grande y, si hace falta, una línea debajo. `tono`: aviso = espera al comité. */
export interface CentroDeLaFila {
  /** Lo grande; con `principalChico`, una palabra en tamaño de texto (no es un marcador). */
  principal: string
  principalChico?: true
  detalle: string | null
  tono: 'normal' | 'tenue' | 'aviso'
}

export interface FilaDeLaLlave {
  clave: string
  cruce: CruceEnVivo
  a: LadoDeLaFila
  b: LadoDeLaFila
  centro: CentroDeLaFila
  /** El que va arriba o ganó: su nombre va en negrita. null = nadie (AS, sin empezar, comité). */
  destacado: 'a' | 'b' | null
  /** El cruce tiene ganador: el otro nombre va atenuado. */
  definido: boolean
  /** Los hoyos del match en el orden del CRUCE (a = el de la izquierda); null = no hay tira que mostrar. */
  hoyos: HoyoDelMatchEnVivo[] | null
  /** Adónde va el ganador y quién lo espera; null en la final, en un bye y mientras el rival no se sabe. */
  siguiente: { ronda: number; nombreDeLaRonda: string; rival: string } | null
  /** Nombre accesible de la fila. */
  etiqueta: string
}


/**
 * Se está jugando: 'en_juego', y un 'por_cerrar' cuya tarjeta no se pudo leer (`match` null: el centro dice «En juego»
 * y no se sabe si hay ganador). Un 'por_cerrar' con ganador ya terminó; en AS, espera al comité.
 */
export function cruceEnJuego(c: Pick<CruceEnVivo, 'estado' | 'match'>): boolean {
  return c.estado === 'en_juego' || (c.estado === 'por_cerrar' && c.match == null)
}

/**
 * El cruce ya tiene resultado: decidido, o el match terminado según la fuente de la copa (`matchDeCopaTerminado`:
 * cerrado o por cerrar) salvo que esté en AS esperando al comité (D1).
 */
export function cruceTerminado(c: Pick<CruceEnVivo, 'estado' | 'match'>): boolean {
  if (c.estado === 'decidido') return true
  if (c.estado === 'bye' || c.estado === 'por_definir' || c.estado === 'sin_empezar' || c.estado === 'sin_terminar') return false
  // Sin la tarjeta no se sabe quién ganó: no se cuenta como terminado (lo dice `cruceEnJuego`).
  if (c.match == null && c.estado === 'por_cerrar') return false
  return matchDeCopaTerminado(c.estado) && !esperaAlComite(c)
}

/** Esperando al comité: AS sin ganador con la tarjeta abierta, o la tarjeta cerrada sin decisión (D1). */
export function esperaAlComite(c: Pick<CruceEnVivo, 'estado' | 'match'>): boolean {
  return c.estado === 'sin_terminar' || (c.estado === 'por_cerrar' && c.match != null && c.match.lider == null)
}

/** El líder del match en el orden del cruce (el match viene en el orden de la tarjeta). */
function liderEnElCruce(c: CruceEnVivo): 'a' | 'b' | null {
  const m = c.match
  if (!m || m.lider == null) return null
  const id = m[m.lider]
  return c.a?.id === id ? 'a' : c.b?.id === id ? 'b' : null
}

function ladoDelGanador(c: CruceEnVivo): 'a' | 'b' | null {
  if (!c.ganador) return null
  return c.a?.id === c.ganador ? 'a' : c.b?.id === c.ganador ? 'b' : null
}

const PALABRA_DE_LA_DECISION: Record<Exclude<DecisionDelCruce, 'jugado' | 'bye'>, string> = {
  walkover: 'walkover',
  retiro: 'retiro',
  desempate: 'desempate',
  comite: 'comité',
}

export function centroDelCruce(c: CruceEnVivo): CentroDeLaFila {
  const m = c.match
  switch (c.estado) {
    case 'bye':
      return { principal: 'bye', detalle: null, tono: 'tenue' }
    case 'por_definir':
    case 'sin_empezar':
      return { principal: 'vs', detalle: null, tono: 'tenue' }
    case 'decidido':
      if (c.decision === 'jugado' || c.decision == null) return { principal: c.resultado ?? 'Terminado', detalle: null, tono: c.resultado ? 'normal' : 'tenue' }
      if (c.decision === 'desempate') return { principal: 'AS', detalle: 'desempate', tono: 'normal' }
      return { principal: PALABRA_DE_LA_DECISION[c.decision as keyof typeof PALABRA_DE_LA_DECISION] ?? c.decision, detalle: null, tono: 'normal' }
    case 'sin_terminar':
      // Sin la tarjeta no se sabe cómo quedó: no se inventa un AS.
      if (!m) return { principal: 'Sin terminar', principalChico: true, detalle: 'Decide el comité', tono: 'aviso' }
      return { principal: m.marcador || 'AS', detalle: 'Decide el comité', tono: 'aviso' }
    case 'por_cerrar':
      if (esperaAlComite(c)) return { principal: m?.marcador || 'AS', detalle: 'Decide el comité', tono: 'aviso' }
      return m ? { principal: m.marcador, detalle: null, tono: 'normal' } : { principal: 'En juego', detalle: null, tono: 'tenue' }
    case 'cerrado':
      return m?.marcador ? { principal: m.marcador, detalle: null, tono: 'normal' } : { principal: 'Terminado', detalle: null, tono: 'tenue' }
    case 'en_juego':
      if (!m) return { principal: 'En juego', detalle: null, tono: 'tenue' }
      return { principal: m.marcador || 'AS', detalle: m.jugados > 0 ? `tras ${m.jugados}` : null, tono: 'normal' }
  }
}

/** Los cruces de la ronda anterior que alimentan cada lado de este (`siguienteCruce`, la regla del cuadro). */
function crucesQueAlimentan(llave: LlaveEnVivo, c: Pick<CruceEnVivo, 'ronda' | 'posicion'>): { a: CruceEnVivo | null; b: CruceEnVivo | null } {
  const rondas = llave.rondas.length
  const previa = llave.rondas[c.ronda - 2]?.cruces ?? []
  const de = (lado: 'a' | 'b') => previa.find((p) => {
    const s = siguienteCruce(p, rondas)
    return s != null && s.posicion === c.posicion && s.lado === lado
  }) ?? null
  return { a: de('a'), b: de('b') }
}

/**
 * Quién puede llegar a un lado vacío: «X o Y» si el cruce anterior ya tiene sus dos jugadores; si no, «Por definir».
 * Va con inicial («M. Vial o J. Undurraga») a propósito (decidido por el CTO en la revisión del PR 6): no es la fila de
 * un jugador sino el aviso de quién puede llegar, y la regla de nombre entero es para la fila del jugador.
 */
function textoPorDefinir(origen: CruceEnVivo | null): string {
  // Cada nombre va entero en su línea («A. Morales o / F. Contreras», nunca «F.» suelto al final).
  const entero = (nombre: string) => nombreConInicial(nombre).replace(/ /g, '\u00A0')
  if (origen?.a && origen.b) return `${entero(origen.a.nombre)} o ${entero(origen.b.nombre)}`
  return 'Por definir'
}

function ladoDeLaFila(llave: LlaveEnVivo, c: CruceEnVivo, lado: 'a' | 'b'): LadoDeLaFila {
  const j = c[lado]
  // Nombre completo: la fila nunca lo abrevia (`NombreEnteroDeLaFila`).
  if (j) return { tipo: 'jugador', nombre: j.nombre, siembra: j.siembra }
  if (c.estado === 'bye') return { tipo: 'vacio' }
  return { tipo: 'por_definir', texto: textoPorDefinir(crucesQueAlimentan(llave, c)[lado]) }
}

/** El rival que espera al ganador en la ronda siguiente (nombre corto, «X o Y»); null si todavía no se sabe (un botón
 *  que solo dijera «Semifinal» no aporta: la pestaña ya está arriba). */
function rivalSiguiente(llave: LlaveEnVivo, c: CruceEnVivo): FilaDeLaLlave['siguiente'] {
  const s = siguienteCruce(c, llave.rondas.length)
  if (!s) return null
  const ronda = llave.rondas[s.ronda - 1]
  const destino = ronda?.cruces.find((x) => x.posicion === s.posicion)
  if (!ronda || !destino) return null
  const otro = s.lado === 'a' ? 'b' : 'a'
  const j = destino[otro]
  // El rival ya conocido va con su nombre completo, como en la fila (nunca abreviado).
  const rival = j ? j.nombre : textoPorDefinir(crucesQueAlimentan(llave, destino)[otro])
  if (rival === 'Por definir') return null
  return { ronda: s.ronda, nombreDeLaRonda: ronda.nombre, rival }
}

function etiquetaDeLaFila(a: LadoDeLaFila, b: LadoDeLaFila, centro: CentroDeLaFila, destacado: 'a' | 'b' | null): string {
  const nombre = (l: LadoDeLaFila) => l.tipo === 'jugador' ? l.nombre : l.tipo === 'por_definir' ? l.texto : ''
  if (a.tipo === 'vacio' || b.tipo === 'vacio') return `${nombre(a.tipo === 'vacio' ? b : a)}, bye`
  const quien = destacado ? `, ${nombre(destacado === 'a' ? a : b)}` : ''
  return `${nombre(a)} contra ${nombre(b)}: ${centro.principal}${quien}${centro.detalle ? `, ${centro.detalle}` : ''}`
}

/** La fila de un cruce. */
export function filaDelCruce(llave: LlaveEnVivo, c: CruceEnVivo): FilaDeLaLlave {
  const a = ladoDeLaFila(llave, c, 'a')
  const b = ladoDeLaFila(llave, c, 'b')
  const centro = centroDelCruce(c)
  const definido = cruceTerminado(c)
  const destacado = c.estado === 'decidido' ? ladoDelGanador(c) : esperaAlComite(c) ? null : liderEnElCruce(c)
  const m = c.match
  const conHoyos = m != null && c.estado !== 'sin_empezar' && m.hoyos.some((h) => h.resultado !== 'not_played')
  const hoyos = conHoyos && m ? (c.a?.id === m.a ? m.hoyos : hoyosEnEspejo(m.hoyos)) : null
  return {
    clave: `${c.ronda}-${c.posicion}`,
    cruce: c,
    a,
    b,
    centro,
    destacado,
    definido: definido && destacado != null,
    hoyos,
    siguiente: c.estado === 'bye' ? null : rivalSiguiente(llave, c),
    etiqueta: etiquetaDeLaFila(a, b, centro, destacado),
  }
}

/** Orden dentro de la pestaña: lo que se juega arriba, después lo definido, lo que falta y al final los bye. */
function grupoDelOrden(c: CruceEnVivo): number {
  if (cruceEnJuego(c) || esperaAlComite(c)) return 0
  if (cruceTerminado(c)) return 1
  if (c.estado === 'bye') return 3
  return 2
}

export function filasDeLaRonda(llave: LlaveEnVivo, ronda: RondaDeLaLlaveEnVivo): FilaDeLaLlave[] {
  return [...ronda.cruces]
    .sort((x, y) => grupoDelOrden(x) - grupoDelOrden(y) || x.posicion - y.posicion)
    .map((c) => filaDelCruce(llave, c))
}

/** Hasta cuántos bye se muestran siempre uno por uno (los 4 de una llave de 12 o los 3 de una de 5). */
export const BYES_SIEMPRE_A_LA_VISTA = 4

/**
 * Los bye de la ronda van juntos en una fila que se despliega cuando son más que los matches y más que
 * `BYES_SIEMPRE_A_LA_VISTA` (una llave de 64 con 40 inscritos: 24 bye y 8 matches; la lista de bye taparía los
 * matches). Juntos van por siembra. `byes` null = no se colapsan (van en `filas`, al final).
 */
export function byesDeLaRonda(filas: readonly FilaDeLaLlave[]): { filas: FilaDeLaLlave[]; byes: FilaDeLaLlave[] | null } {
  const byes = filas.filter((f) => f.cruce.estado === 'bye')
  const matches = filas.filter((f) => f.cruce.estado !== 'bye')
  if (byes.length <= matches.length || byes.length <= BYES_SIEMPRE_A_LA_VISTA) return { filas: [...filas], byes: null }
  const siembra = (f: FilaDeLaLlave) => f.cruce.a?.siembra ?? f.cruce.b?.siembra ?? Number.MAX_SAFE_INTEGER
  return { filas: matches, byes: [...byes].sort((x, y) => siembra(x) - siembra(y)) }
}

/** «24 pasan con bye» / «1 pasa con bye». */
export function textoDeLosByes(n: number): string {
  return `${n} ${n === 1 ? 'pasa' : 'pasan'} con bye`
}

/** La ronda tiene matches en juego (el punto verde de su pestaña). */
export function rondaEnJuego(ronda: RondaDeLaLlaveEnVivo): boolean {
  return ronda.cruces.some(cruceEnJuego)
}

/**
 * La pestaña con que abre la llave: la ronda que se está jugando (o que espera al comité); si no hay, la primera que
 * falta definir; con todo definido, la final.
 */
export function rondaInicial(llave: LlaveEnVivo): number {
  const enJuego = llave.rondas.find((r) => r.cruces.some((c) => cruceEnJuego(c) || esperaAlComite(c)))
  if (enJuego) return enJuego.ronda
  const pendiente = llave.rondas.find((r) => r.cruces.some((c) => c.estado !== 'bye' && c.estado !== 'decidido'))
  return (pendiente ?? llave.rondas[llave.rondas.length - 1]).ronda
}

/**
 * Cuántos matches de la ronda terminaron y cuántos se juegan («2 de 4 terminados · 1 en juego»). Los bye no son
 * matches. null antes de que se juegue el primero (un «0 de 4» no dice nada).
 */
export function resumenDeLaRonda(ronda: RondaDeLaLlaveEnVivo): string | null {
  const matches = ronda.cruces.filter((c) => c.estado !== 'bye')
  const terminados = matches.filter(cruceTerminado).length
  const enJuego = matches.filter(cruceEnJuego).length
  // Antes del primer match un «0 de 4» no dice nada; con todos terminados, los resultados ya lo dicen.
  if (matches.length === 0 || terminados + enJuego === 0 || terminados === matches.length) return null
  return `${terminados} de ${matches.length} ${matches.length === 1 ? 'terminado' : 'terminados'}${enJuego > 0 ? ` · ${enJuego} en juego` : ''}`
}

/** El campeón con cómo ganó la final. null mientras la final no se decide. */
export function campeonDeLaLlaveEnVivo(llave: LlaveEnVivo): { nombre: string; detalle: string } | null {
  if (!llave.campeon) return null
  const final = llave.rondas[llave.rondas.length - 1]?.cruces[0]
  const ganador = final && (final.a?.id === llave.campeon ? final.a : final.b?.id === llave.campeon ? final.b : null)
  if (!final || !ganador) return null
  const rival = final.a?.id === ganador.id ? final.b : final.a
  const contra = rival ? ` a ${nombreConInicial(rival.nombre)}` : ''
  const detalle = final.decision === 'walkover' ? 'Ganó la Final por walkover'
    : final.decision === 'retiro' ? 'Ganó la Final por retiro'
      : final.decision === 'comite' ? 'Ganó la Final por decisión del comité'
        : final.decision === 'desempate' ? `Ganó la Final${contra} en desempate`
          : final.resultado ? `Ganó la Final ${final.resultado}${contra}`
            : `Ganó la Final${contra}`
  return { nombre: ganador.nombre, detalle }
}

/** La llave ya se está jugando: algún match con hoyos o algún cruce decidido que no es bye («En vivo» vs «Por comenzar»). */
export function llaveEmpezada(llave: LlaveEnVivo | null | undefined): boolean {
  return (llave?.rondas ?? []).some((r) => r.cruces.some((c) =>
    (c.estado === 'decidido' && c.decision !== 'bye') || (c.match?.jugados ?? 0) > 0
    || c.estado === 'en_juego' || c.estado === 'por_cerrar' || c.estado === 'sin_terminar' || c.estado === 'cerrado'))
}
