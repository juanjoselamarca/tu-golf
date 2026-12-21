import { esIndiceDeHandicapValido, formatearHandicap, parsearHandicap } from '@/golf/handicap-index-range'
import { enUnaParte, teesDelTexto, type TeeDeLaLista } from './teeDeLaLista'

/** Una línea de la lista pegada en «Varios»: el nombre y, si venían, su hándicap y su tee. */
export interface LineaDeLaLista {
  name: string
  hcp: number | null
  /** El tee escrito en su línea, o el elegido para toda la lista. Sin él, hereda el de su categoría o el del torneo. */
  teeId?: string
  /** El equipo o categoría escrito en su línea o en el título de arriba («Senior:»). Sin él, el elegido para el lote. */
  categoriaId?: string
  /** Con cuenta (traído de otro torneo): entra con ella, no como invitado. */
  userId?: string
}

export interface EquipoDeLaLista { id: string; name: string }

// ── Lo que trae una lista de WhatsApp o de una planilla y no es ni nombre, ni índice, ni tee ──────────────────────
/** «[10:23, 16/12/2026] Juan: » al copiar varios mensajes de WhatsApp. */
const CABECERA_DE_WHATSAPP = /^\[[^\]]*\d{1,2}:\d{2}[^\]]*\]\s*[^:]+:\s*/
/** Marcas invisibles de dirección y de ancho cero que WhatsApp mete al copiar. */
const INVISIBLES = /[​-‏‪-‮⁠-⁩﻿]/g
/** «1.», «1)», «1 -», «1º», «1️⃣», o el número de una columna de Excel, siempre que después venga el nombre. */
const NUMERACION = /^\s*(?:#\s*)?(?:\d️?⃣)+\s*|^\s*(?:#\s*)?\d{1,3}\s*[.):º°-]*[\s.):º°-]\s*(?=[*_(]*\p{L})|^\s*\d{1,3}[.):º°-]+(?=[*_(]*\p{L})/u
const VINETA = /^[\s\-–—•·▪◦●○■□✓✔☑✅►▶>*]+(?=[^\s\d])/u
const EMOJI = /[\p{Extended_Pictographic}️⃣]/gu
const EMAIL = /\S+@\S+/g
const RUT = /(?<![\d.,])\d{1,2}\.?\d{3}\.?\d{3}-[\dkK](?![\p{L}\d])/gu
/** Un celular chileno, uno internacional con «+», u ocho o más dígitos seguidos. */
const TELEFONO = /(?<![\d.,])(?:\(?\+?56\)?[\s-]*9[\s-]*\d{4}[\s-]*\d{4}|\+\d{1,3}(?:[\s-]\d{2,4}){2,4}|\+?\d{8,14}|9[\s-]\d{4}[\s-]\d{4})(?!\d)/g
/** «hcp 18», «índice: 18»: el rótulo sobra, el número que sigue queda en su propia parte. «sin índice» sobra entero. */
const SIN_INDICE = /(?<!\p{L})(?:sin\s+(?:hcp|hdcp|h[aá]ndicap|[ií]ndice)|s\/(?:h|i|hcp)|n\/a)(?!\p{L})\.?/giu
const ROTULO_DEL_INDICE = /(?<!\p{L})(?:hcp|hdcp|h[aá]ndicap|[ií]ndice|index)(?!\p{L})\.?/giu
const COMA_DECIMAL = /(?<![\d.,])(\d{1,3}),(\d{1,2})(?![\d.]|,\d)/g
/** «Juan,18,5», todo pegado: el decimal de un índice es uno solo («Juan,18,22» son dos números). */
const COMA_DECIMAL_PEGADA = /(?<=[^\d\s],)(\d{1,2}),(\d)(?![\d.]|,\d)/g
const SEPARADOR = /[,;\t|()]+|\s[-–—:/]\s|:\s/

const NUMERO = /^[+-]?\d+(?:\.\d+)?$/
/** Un número pegado al nombre por un espacio, con signo o decimal: «Ana +2», «Juan Pérez 18.5». */
const NUMERO_TRAS_ESPACIO = /^(.*\S)\s+([+-]\d+(?:\.\d+)?|\d+\.\d+)(?:\s+(\p{L}[\p{L}\s]*))?$/u
/** Un entero tras un espacio: solo es índice si antes hay nombre y apellido («Juan Pérez 18»; «Invitado 1» es un nombre). */
const ENTERO_TRAS_ESPACIO = /^(\p{L}[\p{L}.'’-]*(?:\s+\p{L}[\p{L}.'’-]*)+)\s+(\d{1,2})(?:\s+(\p{L}[\p{L}\s]*))?$/u
const NOMBRE_NUMERADO = /(?<!\p{L})(?:invitad[oa]|jugador[a]?|equipo|pareja|grupo|reserva|cupo)(?!\p{L})/iu
const SOLO_LETRAS = /^[\p{L}\s.'’-]+$/u
const ES_UN_CLUB = /(?<!\p{L})(?:club|golf|country|c\.?\s?g\.?|soci[oa]|visita)(?!\p{L})/iu
/** Los títulos de una planilla: la primera fila con alguno de estos y sin números no es un jugador. */
const TITULOS = /^(?:n[°º]?|nro\.?|#|nombres?|apellidos?|jugador(?:es|a)?|socio|[ií]ndice|index|hcp|hdcp|h[aá]ndicap|tees?|salida|club|tel[eé]fono|celular|correo|e-?mail|rut|categor[ií]a)$/i

/** «Inscritos sábado», «Lista torneo», «Confirmados:»: el título que encabeza una lista de WhatsApp. */
const ENCABEZADO = /^(?:listad?o?|inscritos|inscripciones|jugadores|participantes|confirmados|titulares|reservas|suplentes|n[oó]mina|torneo|campeonato)(?!\p{L})|^[^\d;\t]+:$/iu
/** «20/12», «20/12/2026», «8:30», «8:30 hrs», «8.30 hrs», con su rótulo si lo trae («Salida 8:30», «Salida 8.30»). */
const FECHA_U_HORA = /(?:(?<!\p{L})(?:salidas?|hora|fecha)[\s:]*)?(?<![\d.]|\d,)(?:\d{1,2}[/:]\d{1,2}(?:[/:]\d{2,4})?(?:\s*(?:hrs?|hs|h|horas|am|pm)(?!\p{L}))?|\d{1,2}\.\d{2}\s*(?:hrs?|hs|h|horas|am|pm)(?!\p{L}))(?!\d)|(?<!\p{L})(?:salidas?|hora)[\s:]*\d{1,2}\.\d{2}(?!\d)/giu
const FECHA = /(?<![\d.]|\d,)\d{1,2}\/\d{1,2}(?!\d)/
const FECHA_DE_NACIMIENTO = /\/\d{1,2}\/(?:19\d\d|20[01]\d|[3-9]\d)(?!\d)/
const DIA = '(?:lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo|lun|mar|mi[eé]|jue|vie|s[aá]b|dom)'
/** «Domingo» y «Mar» también son nombres: solos con una fecha o una hora son el día, con un apellido no. */
const SOLO_EL_DIA = new RegExp(`^${DIA}$`, 'iu')
/** Solo al principio: «Copa Senior 20/12» es un título y «Juan Pérez 8:30 Club Los Leones» es un jugador. */
const PARTE_COMO_TITULO = new RegExp(`^(?:${DIA} )?(?:golf|copa|torneo|club|c\\.? ?g\\.?|fecha|almuerzo|premiaci[oó]n)(?!\\p{L})`, 'iu')
/** «Hora de salida 8:30», «Salidas desde las 8:00»: ninguna palabra puede ser un nombre. */
const SOLO_ROTULOS = /^(?:(?:horarios?|horas?|salidas?|turno|tanda|fecha|d[ií]a|primer[oa]?|segund[oa]|tercer[oa]?|cuart[oa]|quint[oa]|sext[oa]|[uú]ltim[oa]|siguiente|desde|partir|partida|inicio|shotgun|de|del|el|la|las|a)(?: |$))+$/iu
/** «Grupo 1», «Grupo 1 8:00», «Hoyo 10»: separa los grupos de una lista ya armada. */
const ROTULO_DE_GRUPO = /^(?:grupo|salida|l[ií]nea|hoyo|tee|foursome|turno|tanda)\s*(?:n[°º]\s*)?(?:\d{1,2}|[a-h])$/iu
/**
 * «Golf sábado 20/12», «Domingo 9:00»: una fecha o una hora, sin índice y sin nadie. La única fecha de la lista, arriba de
 * todos, es la del torneo («Los Leones 20/12»). Cualquier otra línea con fecha u hora es la de un jugador.
 */
function esTituloConFecha(fila: string, primeraConFecha: boolean): boolean {
  const resto = fila.replace(FECHA_U_HORA, ' ').replace(/[\s,.:()–—-]+/g, ' ').trim()
  if (ROTULO_DE_GRUPO.test(resto)) return true
  if (fila.search(FECHA_U_HORA) < 0 || /\d/.test(resto)) return false
  return !resto || SOLO_EL_DIA.test(resto) || SOLO_ROTULOS.test(resto) || PARTE_COMO_TITULO.test(resto)
    || (primeraConFecha && FECHA.test(fila) && !FECHA_DE_NACIMIENTO.test(fila))
}
/** Los que vienen después de este título no juegan, salvo que el organizador diga que sí. */
const DE_RESERVA = /reserva|suplente|espera/i

/** «Senior», «Equipo Senior:», «SENIOR (8)» → el equipo de ese nombre. */
function textoAEquipo(texto: string, equipos: readonly EquipoDeLaLista[]): string | null {
  const clave = claveDelNombre(enUnaParte(texto.replace(/\(\s*\d+\s*\)\s*:?\s*$/, '')))
  const sinRotulo = clave.replace(/^(?:equipo|categoria)\s+/, '')
  return equipos.find((e) => [clave, sinRotulo].includes(claveDelNombre(enUnaParte(e.name))))?.id ?? null
}

interface LineaLeida {
  linea: LineaDeLaLista
  /** Texto que no se usó (sin correos, teléfonos ni RUT). */
  descartado: string[]
  /** «Pérez, Juan» se leyó «Juan Pérez»: lo que había antes de la coma, por si era el nombre completo. */
  invertido: string | null
  /** El color está en las dos cartas y la línea no dice cuál. */
  teesPosibles: TeeDeLaLista[]
}

function limpiar(fila: string): string {
  return fila
    .replace(INVISIBLES, '').replace(/ /g, ' ')
    .replace(CABECERA_DE_WHATSAPP, '')
    .replace(NUMERACION, '').replace(EMOJI, ' ').replace(VINETA, '').replace(NUMERACION, '')
    .replace(/[*_~]/g, '')
    .replace(EMAIL, '\t').replace(RUT, '\t').replace(TELEFONO, '\t')
    .replace(SIN_INDICE, '\t').replace(ROTULO_DEL_INDICE, '\t')
    .replace(COMA_DECIMAL, '$1.$2').replace(COMA_DECIMAL_PEGADA, '$1.$2')
}

/** Una fila → nombre, índice y tee. El orden de las partes no importa: el nombre es el primer texto. */
function leerFila(fila: string, tees: readonly TeeDeLaLista[], equipos: readonly EquipoDeLaLista[]): LineaLeida | null {
  const limpia = limpiar(fila).replace(FECHA_U_HORA, '\t')
  const numeros: string[] = []
  const textos: string[] = []
  let teeId: string | undefined
  let teesPosibles: TeeDeLaLista[] = []
  let categoriaId: string | undefined
  const tomarTexto = (texto: string) => {
    // El primer texto es el nombre, aunque sea un color o un equipo («Pedro Blanco»).
    if (textos.length === 0) { textos.push(texto); return }
    const equipo = textoAEquipo(texto, equipos)
    const posibles = teesDelTexto(texto, tees)
    // «azul» con un equipo Azul y un tee azul no dice cuál: queda sin usar, a la vista. «tee azul» y «equipo azul» sí.
    if (equipo && posibles.length > 0) { textos.push(texto); return }
    if (equipo && !categoriaId) { categoriaId = equipo; return }
    if (teeId || teesPosibles.length > 0) { textos.push(texto); return }
    if (posibles.length === 1) teeId = posibles[0].id
    else if (posibles.length > 1) teesPosibles = posibles
    else textos.push(texto)
  }
  for (const parte of limpia.split(SEPARADOR).map((s) => s?.trim().replace(/\s+/g, ' ')).filter(Boolean)) {
    if (NUMERO.test(parte)) { if (textos.length > 0) numeros.push(parte); continue }
    const m = NUMERO_TRAS_ESPACIO.exec(parte) ?? (NOMBRE_NUMERADO.test(parte) ? null : ENTERO_TRAS_ESPACIO.exec(parte))
    if (!m) { tomarTexto(parte); continue }
    tomarTexto(m[1])
    numeros.push(m[2])
    if (m[3]) tomarTexto(m[3])
  }
  if (textos.length === 0) return null

  // Dos números (índice y HCP de una planilla): el índice es el que trae decimal.
  const numero = numeros.find((n) => n.includes('.')) ?? numeros[0]
  const [primero, ...resto] = textos
  const segundo = resto[0]
  const esNombre = segundo != null && SOLO_LETRAS.test(segundo) && SOLO_LETRAS.test(primero) && !ES_UN_CLUB.test(segundo) && segundo.split(' ').length <= 3
  // Solo si van uno al lado del otro: «Juan Pérez - pagado» o «Juan Pérez, 12, verde» no traen el nombre partido.
  const seguidos = (separador: string) => segundo != null && new RegExp(`${flexible(primero)}\\s*${separador}\\s*${flexible(segundo)}`).test(limpia)
  let name = primero
  let invertido: string | null = null
  let descartado = resto
  if (esNombre && seguidos('\\t') && !primero.includes(' ')) {
    // Nombre y apellido en columnas separadas.
    name = `${primero} ${segundo}`
    descartado = resto.slice(1)
  } else if (esNombre && seguidos(',')) {
    // «Pérez, Juan»: así lista a los socios un club.
    name = `${segundo} ${primero}`
    invertido = primero
    descartado = resto.slice(1)
  }
  return {
    linea: { name, hcp: numero != null ? parsearHandicap(numero) : null, ...(teeId ? { teeId } : {}), ...(categoriaId ? { categoriaId } : {}) },
    descartado, invertido, teesPosibles,
  }
}

const flexible = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+')

/** Una línea suelta: {nombre, hándicap, tee}. null = no trae un nombre. */
export function parseBatchLine(line: string, tees: readonly TeeDeLaLista[] = []): LineaDeLaLista | null {
  return leerFila(line, tees, [])?.linea ?? null
}

/** Una línea vuelta a escribir para el campo (las que no entraron quedan escritas). "+2" es el plus (−2). */
export function escribirLinea(
  { name, hcp, teeId, categoriaId }: LineaDeLaLista, tees: readonly TeeDeLaLista[] = [], equipos: readonly EquipoDeLaLista[] = [],
): string {
  const tee = teeId ? tees.find((t) => t.id === teeId) : null
  const equipo = equipos.find((e) => e.id === categoriaId)?.name
  const textoDelTee = tee && (textoAEquipo(tee.texto, equipos) ? `tee ${tee.texto}` : tee.texto)
  const textoDelEquipo = equipo && (teesDelTexto(enUnaParte(equipo), tees).length > 0 ? `equipo ${enUnaParte(equipo)}` : enUnaParte(equipo))
  return [name, hcp == null ? null : formatearHandicap(hcp), textoDelTee, textoDelEquipo].filter((x) => x != null).join(', ')
}

/** ¿El número de la línea es un índice que el servidor rechaza? Mismo predicado que `/api/torneos/[slug]/players`. */
export function hcpFueraDeRango(l: LineaDeLaLista): boolean {
  return l.hcp != null && !esIndiceDeHandicapValido(l.hcp)
}

/** «185» suele ser 18.5 con la coma perdida. null = no hay una lectura evidente. */
export function indiceSugerido(l: LineaDeLaLista): number | null {
  if (!hcpFueraDeRango(l) || !Number.isInteger(l.hcp)) return null
  const conComa = (l.hcp as number) / 10
  return esIndiceDeHandicapValido(conComa) ? conComa : null
}

/** Lo que se descarta de una línea: el texto que trae además del nombre, sin correos, teléfonos ni RUT. */
export interface LineaConDescarte {
  name: string
  descartado: string
}

/** Para comparar nombres: sin mayúsculas, tildes ni espacios de más («José  Pérez» = «jose perez»). */
export const claveDelNombre = (name: string) =>
  name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()

export interface ListaLeida {
  lineas: LineaDeLaLista[]
  /** La fila del texto de cada línea, para corregirla ahí mismo. */
  filas: number[]
  /** Nombres que vienen más de una vez en la lista, cada uno una vez. */
  repetidos: string[]
  descartes: LineaConDescarte[]
  /** Títulos de la lista («Inscritos sábado»): no son jugadores. */
  encabezados: string[]
  /** Los que vienen después de un título que no es un equipo («Reservas:»), con la fila del título. */
  secciones: Array<{ titulo: string; fila: number; deReserva: boolean; filasDeJugadores: number[] }>
  /** Posiciones (en `lineas`) con un color que está en las dos cartas. */
  teesDudosos: Array<{ i: number; posibles: TeeDeLaLista[] }>
  /** Posiciones (en `lineas`) leídas como «Apellido, Nombre», con lo que había antes de la coma. */
  invertidas: Array<{ i: number; antesDeLaComa: string }>
}

/** La lista pegada entera, con todo lo que conviene revisar antes de agregarla. */
export function leerListaPegada(texto: string, tees: readonly TeeDeLaLista[] = [], equipos: readonly EquipoDeLaLista[] = []): ListaLeida {
  const r: ListaLeida = { lineas: [], filas: [], repetidos: [], descartes: [], encabezados: [], secciones: [], teesDudosos: [], invertidas: [] }
  const filas = texto.split('\n')
  // Con una fecha en cada línea (la de nacimiento), la de arriba es la de un jugador y no la de la lista.
  const variasConFecha = filas.filter((f) => FECHA.test(limpiar(f))).length > 1
  let equipoDelTitulo: string | undefined
  let seccion: ListaLeida['secciones'][number] | null = null
  filas.forEach((fila, k) => {
    if (r.lineas.length === 0 && esFilaDeTitulos(fila)) return
    const sinMarcas = limpiar(fila).trim()
    const equipo = textoAEquipo(sinMarcas, equipos)
    if (equipo) { equipoDelTitulo = equipo; seccion = null; return }
    const titulo = sinMarcas.replace(/:$/, '')
    // La hora o el grupo no cambian a qué equipo pertenecen los que siguen.
    if (esTituloConFecha(titulo, r.lineas.length === 0 && !variasConFecha)) { r.encabezados.push(titulo); return }
    if (ENCABEZADO.test(sinMarcas)) {
      r.encabezados.push(titulo)
      equipoDelTitulo = undefined
      seccion = { titulo, fila: k, deReserva: DE_RESERVA.test(titulo), filasDeJugadores: [] }
      r.secciones.push(seccion)
      return
    }
    const leida = leerFila(fila, tees, equipos)
    if (!leida) return
    if (equipoDelTitulo && !leida.linea.categoriaId) leida.linea.categoriaId = equipoDelTitulo
    seccion?.filasDeJugadores.push(k)
    if (leida.teesPosibles.length > 0) r.teesDudosos.push({ i: r.lineas.length, posibles: leida.teesPosibles })
    if (leida.invertido != null) r.invertidas.push({ i: r.lineas.length, antesDeLaComa: leida.invertido })
    r.lineas.push(leida.linea)
    r.filas.push(k)
    if (leida.descartado.length > 0) r.descartes.push({ name: leida.linea.name, descartado: leida.descartado.join(', ') })
  })
  const vistos = new Set<string>()
  const avisados = new Set<string>()
  const primero = new Map<string, string>()
  for (const { name } of r.lineas) {
    const clave = claveDelNombre(name)
    if (!primero.has(clave)) primero.set(clave, name)
    if (vistos.has(clave) && !avisados.has(clave)) avisados.add(clave)
    vistos.add(clave)
  }
  r.repetidos = [...primero].filter(([clave]) => avisados.has(clave)).map(([, name]) => name)
  return r
}

function esFilaDeTitulos(fila: string): boolean {
  if (/\d/.test(fila)) return false
  const partes = fila.split(/[,;\t|]+/).map((s) => s.trim()).filter(Boolean)
  return partes.length > 0 && partes.every((p) => TITULOS.test(p))
}

/** El texto con unas filas cambiadas (string) o quitadas (null): así se corrige una duda sin reescribir la lista. */
export function cambiarFilas(texto: string, cambios: ReadonlyMap<number, string | null>): string {
  return texto.split('\n').flatMap((fila, k) => {
    const nueva = cambios.get(k)
    return nueva === undefined ? [fila] : nueva === null ? [] : [nueva]
  }).join('\n')
}

/** Una línea que el servidor no inscribió, con el motivo que dio (o el de la conexión). */
export interface LineaFallida extends LineaDeLaLista {
  motivo: string
}

/** Lo que devuelve inscribir un lote: cuántos entraron y cuáles no. */
export interface ResultadoDeInscribir {
  agregados: number
  fallidas: LineaFallida[]
}
