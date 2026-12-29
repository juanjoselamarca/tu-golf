// src/lib/data/tournaments/lista-de-chequeo-de-inicio.ts
//
// La hoja «Iniciar torneo» del panel (diseño v26): qué está listo y qué falta antes de iniciar, ítem por ítem. No
// define ninguna regla nueva: compone los predicados de `motivo-para-no-iniciar.ts`, que es la fuente única de lo
// que bloquea (la usa también la ruta de inicio). Invariante, con test: `motivoParaNoIniciar(...) === null` ⇔
// ningún ítem bloquea. Lo que el motivo frena y no tiene ítem propio cae en «otro», con el mismo texto del motivo.
//
// Módulo PURO, como el motivo: lo usa el cliente.

import { inscritoAprobado } from '@/golf/tournament-status'
import { avisoSinTeeEnGross, sinTeeSoloInforma } from '@/golf/courses/jugadores-sin-tee'
import { isMatchPlayFormat, isTeamFormat } from '@/golf/formats'
import { esCopaPorEquipos } from '@/golf/torneo/copa-por-equipos'
import { cuantasSalidas, unidadDelGrupo } from '@/golf/torneo/salidas'
import { motivoTamanoDeEquipo, tamanoDeEquipoConfigurado } from '@/golf/torneo/gestion-en-juego'
import { leerHandicapDeEquipo } from '@/lib/draft/team-config-legacy'
import type { InscritoConIndice } from '@/golf/core/compute-player-course-hcp'
import {
  aprobadosQueSalen,
  avisoSinIndice,
  jugadoresSinGrupo,
  jugadoresSinIndice,
  listaCorta,
  MOTIVO_FALTAN_JUGADORES,
  motivoAnotadores,
  motivoDeLaLlave,
  motivoEquiposDeLaCopa,
  motivoGruposDeMatchPlay,
  motivoParaNoIniciar,
  motivoHandicapDeLosGrupos,
  motivoSinGrupo,
  motivoSinIndice,
  motivoSinTee,
  motivoTarjetasIncompletas,
  ningunGrupoConAnotador,
  playerName,
  soloAprobados,
  type GrupoParaIniciar,
  type JugadorParaIniciar,
  type TorneoParaIniciarMotivo,
} from './motivo-para-no-iniciar'

/** La pestaña del panel donde se arregla un ítem (`PestanaDelPanel`; acá como texto para no depender de la UI). */
export type PasoDondeSeArregla = 'inscritos' | 'grupos'

export type ClaveDeChequeo = 'inscritos' | 'indice_y_tee' | 'llave' | 'todos_en_salida' | 'matches_completos' | 'equipos_de_la_copa' | 'anotador' | 'otro'

export interface ItemDeChequeo {
  clave: ClaveDeChequeo
  /** Listo. */
  ok: boolean
  /** Pendiente que impide iniciar (un pendiente que no bloquea es un aviso). */
  bloquea: boolean
  /** La línea corta del ítem. */
  titulo: string
  /**
   * Qué falta, con nombres; null si está listo. Un ítem listo (`ok`) puede traer igual un aviso gris que no pide nada
   * (sin tee en gross: «Sin tee: X · juega con la tarjeta del torneo»).
   */
  detalle: string | null
  /** Cuántos faltan, cuando el detalle los nombra (jugadores sin salida). */
  cantidad?: number
  /** Dónde se arregla; null si no hay un lugar en el panel («otro»). */
  pestana: PasoDondeSeArregla | null
}

export interface ListaDeChequeoDeInicio {
  items: ItemDeChequeo[]
  /** El motivo de la fuente única (`motivoParaNoIniciar`), o null si se puede iniciar. */
  motivo: string | null
  /** «12 jugadores · 6 matches». */
  resumen: string
  /** Ids de los aprobados sin índice que la hoja nombra: la ruta de inicio no vuelve a pedir confirmarlos. */
  sinIndiceIds: string[]
  /** El aviso de los sin índice (`avisoSinIndice`), aparte: «Revisar» lo muestra entero en la fila «Tees y HCP». */
  avisoSinIndice: string | null
  /** El motivo de los sin tee cuando impide iniciar (`motivoSinTee`), con el texto del diseño v4. */
  motivoSinTee: string | null
  /** El motivo de los sin índice cuando impide iniciar (`motivoSinIndice`: match play y equipos en neto). */
  motivoSinIndice: string | null
  /** Cómo se llama el grupo («match», «pareja», «equipo», «grupo»): la misma palabra en la hoja y en el panel. */
  unidad: { uno: string; varios: string }
}

type Inscrito = JugadorParaIniciar & InscritoConIndice & { status: string }

interface Args {
  /** Formato RESUELTO (`resolveFormatoJuego`). */
  format: string | null
  /** TODOS los inscritos, con su `status` (se filtran a aprobados como en la ruta). */
  players: Inscrito[]
  groups: GrupoParaIniciar[]
  teamConfig?: unknown
  torneo?: TorneoParaIniciarMotivo
  hcpCalcMode?: string | null
  /**
   * Ids de los aprobados sin tee resuelto (`idsSinTee`: la cancha tiene tees y ninguno le calza). Bloquea en neto con
   * hándicap WHS (`motivoSinTee`); si no, solo avisa. `undefined` = tees no leídos.
   */
  sinTeeIds?: readonly string[]
}

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`

export function listaDeChequeoDeInicio({
  format, players, groups, teamConfig, torneo: torneoSinTees = {}, hcpCalcMode, sinTeeIds,
}: Args): ListaDeChequeoDeInicio {
  const aprobados = players.filter((p) => inscritoAprobado(p.status))
  const grupos = soloAprobados(groups, aprobados)
  // Los sin tee entran al motivo (la ruta de inicio los lee igual, `leerParaIniciar`): la hoja frena lo mismo que ella.
  const torneo: TorneoParaIniciarMotivo = { ...torneoSinTees, ...(sinTeeIds ? { sinTeeIds } : null) }
  const motivo = motivoParaNoIniciar(format, aprobados, grupos, teamConfig, torneo)
  const conJugadores = grupos.filter((g) => g.players.length > 0)
  const esMatch = isMatchPlayFormat(format)
  const esEquipo = isTeamFormat(format)

  const items: ItemDeChequeo[] = []
  // Solo el NOMBRE de la unidad («pareja» con equipos de 2), con el mismo default `?? 2` que el panel (useGroups). Si el
  // equipo está completo lo decide `maxJugadoresDelGrupo` / `equipoIncompleto` (gestion-en-juego.ts): tamaño explícito
  // dentro del rango → «completo / debería tener N»; sin tamaño → el rango del formato.
  // TODO(#1025): leer el tamaño con `tamanoDeEquipoConfigurado(teamConfig)` (gestion-en-juego.ts; entero ≥1 o null, sin
  // default) y dejar acá solo el `?? 2` del nombre de la unidad.
  const tamano = (teamConfig as { size?: unknown } | null | undefined)?.size
  const unidad = unidadDelGrupo(esMatch, esEquipo, typeof tamano === 'number' ? tamano : 2)
  // «· 3 salidas» cuando los grupos ya tienen hora (`cuantasSalidas`; sin horarios no se cuentan).
  const salidas = cuantasSalidas(conJugadores.map((g) => g.tee_time ?? null))
  const resumen = [
    plural(aprobados.length, 'jugador', 'jugadores'),
    plural(conJugadores.length, unidad.uno, unidad.varios),
    ...(salidas != null && conJugadores.length > 0 ? [plural(salidas, 'salida', 'salidas')] : []),
  ].join(' · ')

  // Sin aprobados no hay nada que revisar: un solo ítem que manda a inscribir. Antes la hoja mostraba en verde
  // «Índice y tee de todos» y «Todos con salida» con 0 jugadores (Juanjo 07-dic: ticks sobre nada).
  if (aprobados.length === 0) {
    items.push({ clave: 'inscritos', ok: false, bloquea: true, titulo: 'Sin jugadores aprobados', detalle: MOTIVO_FALTAN_JUGADORES, pestana: 'inscritos' })
    if (motivo != null && motivo !== MOTIVO_FALTAN_JUGADORES) {
      items.push({ clave: 'otro', ok: false, bloquea: true, titulo: 'Falta un paso', detalle: motivo, pestana: null })
    }
    return { items, motivo, resumen, sinIndiceIds: [], avisoSinIndice: null, motivoSinTee: null, motivoSinIndice: null, unidad }
  }

  // Índice: en match play y equipos en neto bloquea (`motivoSinIndice`); en neto individual avisa (compite solo en
  // gross y se confirma al iniciar); en gross no se exige.
  // Tee: en neto con hándicap WHS bloquea (diseño v4 17-dic, pantalla 9: «Sin tee no hay HCP para su match»): sin tee
  // el HCP sale del rating general de la cancha y no del tee que juega (WHS 6.1; damas y varones difieren ~8 golpes en
  // Hacienda Chicureo blanco). En gross o con HCP crudo el tee no decide el HCP
  // (sí la tarjeta: par y SI): avisa sin frenar.
  const sinIndice = jugadoresSinIndice(aprobados, { format, hcpCalcMode, modoJuego: torneo.modoJuego })
  const sinTee = aprobados.filter((p) => (sinTeeIds ?? []).includes(p.id))
  const motivoTee = motivoSinTee(format, aprobados, torneo)
  const motivoIndice = motivoSinIndice(format, aprobados, grupos, { ...torneo, hcpCalcMode })
  // El mismo aviso de la confirmación de inicio («compite solo en gross»).
  const avisoIndice = avisoSinIndice(sinIndice, hcpCalcMode)
  // Gross (`sinTeeSoloInforma`): el sin tee no falta, se nombra en gris (decisión de Juanjo, 18-dic). Neto crudo: avisa
  // sin frenar. Neto WHS: frena (`motivoSinTee`).
  const enGross = sinTeeSoloInforma(torneo.modoJuego)
  const nombresSinTee = sinTee.length > 0 ? listaCorta(sinTee.map(playerName)) : null
  const faltas = [motivoIndice ?? avisoIndice, motivoTee ?? (nombresSinTee && !enGross ? `Sin tee: ${nombresSinTee}.` : null)]
    .filter((x): x is string => x != null)
  const avisoTee = motivoTee == null && nombresSinTee && enGross ? avisoSinTeeEnGross(nombresSinTee) : null
  const detalle = [...faltas, avisoTee].filter((x): x is string => x != null)
  items.push({
    clave: 'indice_y_tee',
    ok: faltas.length === 0,
    bloquea: motivoTee != null || motivoIndice != null,
    // Con un sin tee en gris, «Índice y tee de todos» lo contradiría: dice solo lo que está completo.
    titulo: faltas.length > 0 ? 'Falta índice o tee' : avisoTee ? 'Índice de todos' : 'Índice y tee de todos',
    detalle: detalle.length === 0 ? null : detalle.join(' '),
    pestana: 'inscritos',
  })

  // Llave (match play de eliminación directa): armada con los aprobados de ahora y cada match con su grupo.
  if (torneo.llave) {
    const motivoLlave = motivoDeLaLlave(aprobados, grupos, torneo.llave)
    items.push({
      clave: 'llave',
      ok: motivoLlave == null,
      bloquea: motivoLlave != null,
      titulo: motivoLlave == null ? 'Llave armada' : torneo.llave.cruces.length === 0 ? 'Falta armar la llave' : 'Revisa la llave',
      detalle: motivoLlave,
      pestana: 'grupos',
    })
  }

  // Con llave, quien pasa con bye no juega la ronda 1: no le falta salida.
  const sinGrupo = jugadoresSinGrupo(aprobadosQueSalen(aprobados, torneo.llave), grupos)
  items.push({
    clave: 'todos_en_salida',
    ok: sinGrupo.length === 0,
    bloquea: sinGrupo.length > 0,
    titulo: sinGrupo.length === 0 ? 'Todos con salida' : plural(sinGrupo.length, 'jugador sin salida', 'jugadores sin salida'),
    detalle: sinGrupo.length === 0 ? null : listaCorta(sinGrupo.map(playerName)),
    cantidad: sinGrupo.length,
    // Las salidas se arman en «Grupos», no en la lista de inscritos.
    pestana: 'grupos',
  })

  // Matches (match play) o equipos (formatos de equipo): el mismo predicado que el motivo, con el mismo filtro.
  const motivoArmado = esMatch ? motivoGruposDeMatchPlay(format, grupos) : esEquipo ? motivoTamanoDeEquipo(format, grupos, tamanoDeEquipoConfigurado(teamConfig), leerHandicapDeEquipo(teamConfig)) : null
  if (esMatch || esEquipo) {
    const n = conJugadores.length
    const nombre = esMatch ? ['match completo', 'matches completos'] : ['equipo completo', 'equipos completos']
    items.push({
      clave: 'matches_completos',
      ok: motivoArmado == null && n > 0,
      bloquea: motivoArmado != null,
      // Sin ninguno armado, «0 matches completos» confunde: se dice que falta armarlos.
      titulo: motivoArmado != null ? (esMatch ? 'Matches incompletos' : 'Equipos incompletos')
        : n === 0 ? (esMatch ? 'Sin matches armados' : 'Sin equipos armados')
        : plural(n, nombre[0], nombre[1]),
      detalle: motivoArmado,
      pestana: 'grupos',
    })
  }

  // Copa por equipos: uno de cada equipo en cada match (solo si los matches ya están completos: un ítem a la vez).
  const esCopa = esCopaPorEquipos(format, torneo.categorias)
  if (esCopa && motivoArmado == null && conJugadores.length > 0) {
    const motivoEquipos = motivoEquiposDeLaCopa(format, aprobados, grupos, torneo.categorias)
    items.push({
      clave: 'equipos_de_la_copa',
      ok: motivoEquipos == null,
      bloquea: motivoEquipos != null,
      // El detalle dice cuál de los dos casos es (un jugador sin equipo o dos del mismo en un match).
      titulo: motivoEquipos == null ? 'Un jugador de cada equipo por match' : 'Revisa los equipos',
      detalle: motivoEquipos,
      // El equipo de un jugador se cambia en su fila de la lista de inscritos.
      pestana: 'inscritos',
    })
  }

  const motivoAnotador = motivoAnotadores(aprobados, grupos, torneo.organizerId)
  const ninguno = ningunGrupoConAnotador(grupos)
  items.push({
    clave: 'anotador',
    ok: motivoAnotador == null && !ninguno,
    bloquea: motivoAnotador != null,
    // «Falta» solo si hay un grupo sin anotador; si el elegido ya no sale con su grupo, se revisa.
    titulo: motivoAnotador != null ? (conJugadores.some((g) => !g.anotador_user_id) ? 'Falta anotador' : 'Revisa el anotador') : ninguno ? 'Sin anotador' : 'Anotador en cada grupo',
    // Sin ninguno se puede iniciar: es una opción, no un error. El detalle dice las dos (Juanjo 07-dic no sabía cuál era).
    detalle: motivoAnotador ?? (ninguno
      ? `Puedes iniciar así: cada jugador anota su tarjeta. Si prefieres que anote uno por ${unidad.uno}, elígelo en cada ${unidad.uno}.`
      : null),
    pestana: 'grupos',
  })

  // Lo que el motivo frena y ningún ítem cubre (varias rondas, hoyo de salida, mínimo de jugadores, hándicap de
  // equipo, tarjeta incompleta): va tal cual, para que la hoja nunca deje iniciar lo que la ruta rechaza.
  const cubiertos = new Set(items.filter((i) => i.bloquea).map((i) => i.detalle))
  if (sinGrupo.length > 0) cubiertos.add(motivoSinGrupo(sinGrupo))
  if (motivoTee != null) cubiertos.add(motivoTee)
  if (motivoIndice != null) cubiertos.add(motivoIndice)
  if (motivo != null && !cubiertos.has(motivo)) {
    // La tarjeta incompleta y el hándicap de la pareja se arreglan en «Grupos»; el resto (rondas, hoyo de salida, copa
    // de 9 sin WHS) es de la configuración del torneo: sin pestaña.
    const deGrupos = motivo === motivoTarjetasIncompletas(grupos) || motivo === motivoHandicapDeLosGrupos(format, grupos, teamConfig, torneo)
    items.push({ clave: 'otro', ok: false, bloquea: true, titulo: 'Falta un paso', detalle: motivo, pestana: deGrupos ? 'grupos' : null })
  }

  return {
    items,
    motivo,
    resumen,
    sinIndiceIds: sinIndice.map((j) => j.id),
    avisoSinIndice: avisoIndice,
    motivoSinTee: motivoTee,
    motivoSinIndice: motivoIndice,
    unidad,
  }
}
