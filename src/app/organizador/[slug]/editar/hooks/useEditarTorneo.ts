'use client'

// Estado y guardado de «Editar torneo». La pantalla solo pinta (regla «el que toca, ordena»). Se guarda por
// `PATCH /api/torneos/[slug]/edicion`: el gate de plan de la modalidad y el guard de estado viven en el servidor.
// Lo que muestran los tres pasos de crear (PR 11b) vive en un `TournamentConfig` (`config-de-la-edicion.ts`, el único
// adaptador); los nombres de los equipos, los candados y la hoja de cambios siguen acá.

import { useCallback, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useToast } from '@/hooks/useToast'
import { modoDeJuego } from '@/golf/core/rules'
import { opcionDeHoyosActual } from '@/golf/torneo/opciones-de-hoyos'
import { rutaPanelDelTorneo } from '@/golf/torneo/entrada-del-evento'
import {
  errorDeLaFechaDeInicio, errorDeLosNombresDeEquipos, formatosParaElegirAlEditar, hcpPctEditable, motivoDeLaCanchaFija, motivoDeLaModalidadFija,
  motivoDeLasTarjetasArmadas, motivoDeLosEquiposFijos, motivoDeLosHoyosFijos, motivoDelFormatoFijo, motivoDeLaPrimeraSalidaFija, primeraSalidaEditable,
} from '@/golf/torneo/edicion-del-torneo'
import { formatoAdmiteHcpPct, hcpPctSugerido, type HcpPct } from '@/golf/core/playing-handicap'
import { isMatchPlayFormat, isStablefordFormat } from '@/golf/formats'
import { formatoConOpcionDeDesempate } from '@/golf/torneo/desempate-del-torneo'
import { torneoSinCerrar } from '@/golf/tournament-status'
import { captureError } from '@/lib/error-tracking'
import { juegaConLlave } from '@/lib/draft/modos-de-match-play'
import { fichaEnElAviso, hojaDeCambios, type HojaDeCambios, type LoQueVenLosInscritos } from '@/golf/torneo/cambios-para-los-inscritos'
import { buildAvisoDeCambioDelTorneoShare } from '@/golf/share/payload'
import { whatsappShareUrl } from '@/golf/share/whatsapp'
import type { TournamentConfig, TournamentConfigPartial } from '@/lib/draft/types'
import {
  canchaDelTorneoBloqueada, estructuraDelTorneoBloqueada, type TorneoDelFormularioDeEdicion,
} from '@/lib/data/tournaments/editar-torneo'
import { esPortadaMostrable } from '@/lib/eventos/galeria-de-portada'
import { pasoDelCampo, type ClaveDePaso } from '@/app/organizador/nuevo/pasos/pasos'
import type { CourseOption } from '@/app/organizador/nuevo/types'
import { esTablaStablefordValida, sonPuntosOficiales } from '@/golf/core/stableford-score'
import { tablaStablefordDelTorneo } from '@/golf/formats/tabla-stableford'
import { MENSAJE_PUNTOS_STABLEFORD_INVALIDOS } from '@/golf/tournament-config-validator'
import { aplicarCambioDeLaEdicion, configDeLaEdicion, edicionDelConfig } from './config-de-la-edicion'

export type TorneoParaEditar = Pick<TorneoDelFormularioDeEdicion,
  'id' | 'name' | 'slug' | 'format' | 'modo_juego' | 'hcp_pct' | 'hole_count' | 'hoyo_inicio' | 'date_start' | 'date_end'
  | 'total_rounds' | 'fecha_ronda_2' | 'tees_etiqueta' | 'cover_image_url' | 'courses' | 'status' | 'categorias' | 'grupos' | 'inscritos'
  | 'stableford_points' | 'desempate' | 'bracket_mode'>
  & { has_scores?: boolean; first_tee_time?: string | null }

/** Lo que ven los inscritos tal como está guardado (el «antes» de la hoja de cambios). */
export function loGuardado(t: TorneoParaEditar, courses: readonly CourseOption[]): LoQueVenLosInscritos {
  const hoyos = opcionDeHoyosActual(t.hole_count, t.hoyo_inicio ?? 1, t.format)
  return {
    fecha: t.date_start, canchaId: t.courses?.id ?? null, canchaNombre: t.courses?.nombre ?? null,
    ...fichaEnElAviso(courses, t.courses?.id),
    holeCount: hoyos.holeCount, hoyoInicio: hoyos.hoyoInicio, formato: t.format, modo: modoDeJuego(t.modo_juego), hcpPct: t.hcp_pct,
    primeraSalida: t.first_tee_time ?? null,
  }
}

/** Se vuelve a Preparar: de ahí se llega («Editar torneo» en el resumen). */
export const rutaDeRegreso = (slug: string) => rutaPanelDelTorneo(slug, 'preparar')

/** «Vuelve a elegir el tee de N jugadores en Inscritos», o null si no hay nada que avisar. */
export function avisoDeTees(sinEquivalente: number | null): string | null {
  if (sinEquivalente === null) return 'No pudimos revisar el tee de los inscritos: revísalos en Inscritos.'
  if (sinEquivalente <= 0) return null
  return `Vuelve a elegir el tee de ${sinEquivalente} ${sinEquivalente === 1 ? 'jugador' : 'jugadores'} en Inscritos: la cancha del torneo no tiene su tee.`
}

/**
 * El `hcpPct` que viaja al guardar: el elegido siempre que el control se vea (neto, formato que lo admite, torneo sin
 * empezar). Idempotente: no depende de que el cliente sepa qué quedó guardado (una respuesta perdida o un guardado a
 * medias no lo dejan atrás). Si no se ve, undefined: lo guardado no se toca (gross no pisa el %).
 * Con dos organizadores editando a la vez, el último que guarda gana, igual que en los demás campos del formulario.
 */
export function hcpPctQueViaja(a: { seVe: boolean; elegido: HcpPct }): HcpPct | undefined {
  return a.seVe ? a.elegido : undefined
}

/** La misma validación que hace el servidor (`errorDeLaFechaDeInicio`). */
export function errorDeFecha(fecha: string, t: Pick<TorneoParaEditar, 'total_rounds' | 'fecha_ronda_2' | 'date_end'>): string | null {
  return errorDeLaFechaDeInicio(fecha, t)
}

/**
 * Lo que se le muestra al organizador si el servidor rechaza el guardado. Nunca el código crudo (`rate_limited`,
 * `invalid_body`): el mensaje del servidor si viene, o uno propio por estado.
 */
export function mensajeDelRechazo(status: number, message: string | undefined): string {
  if (message) return message
  if (status === 429) return 'Guardaste muchas veces seguidas. Espera unos minutos e intenta de nuevo.'
  if (status === 400) return 'Algún dato no es válido. Revisa el formulario e intenta de nuevo.'
  if (status === 401) return 'Tu sesión expiró. Vuelve a entrar e intenta de nuevo.'
  if (status === 403) return 'No tienes permiso para editar este torneo.'
  return 'No se guardó. Revisa tu señal e intenta de nuevo.'
}

/** Los errores de validación, por la ruta del config que leen los pasos (`DraftFieldErrorsContext`). */
export const CAMPO = { nombre: 'name', fecha: 'date_start', cancha: 'rounds.0.course_id', equipos: 'equipos', puntos: 'stableford_config', foto: 'cover_image_url' } as const

/** Un enlace que la ficha no pintaría (`esPortadaMostrable`) no se guarda: quedaría en la base sin verse nunca. */
export const ERROR_ENLACE_DE_PORTADA = 'Pega el enlace completo de la foto, sin espacios (https://…)'

export function useEditarTorneo(tournament: TorneoParaEditar, courses: readonly CourseOption[]) {
  const router = useRouter()
  const { showError, showSuccess } = useToast()

  // Lo que muestran los tres pasos (nombre, fecha, primera salida, cancha, hoyos, formato, modo, %, portada).
  const [config, setConfig] = useState<TournamentConfig>(() => configDeLaEdicion(tournament))
  const [errores, setErrores] = useState<Record<string, string>>({})
  const [paso, setPaso] = useState<ClaveDePaso>('basico')
  const [equipos, setEquipos] = useState(tournament.categorias)
  const [loading, setLoading] = useState(false)
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null)
  const [avisoTrasGuardar, setAvisoTrasGuardar] = useState<string | null>(null)
  // Guardó y se quedó en la pantalla (hay un aviso de tees o de WhatsApp que leer).
  const [guardado, setGuardado] = useState(false)
  // Lo que ven los inscritos tal como está guardado: el «antes» de la hoja (el % viaja siempre que el control se ve). Parte del
  // servidor y se renueva con cada guardado OK (quedarse en la pantalla y volver a guardar compara contra lo último).
  const [base, setBase] = useState<LoQueVenLosInscritos>(() => loGuardado(tournament, courses))
  // El formulario tal como se guardó la última vez: si difiere del actual, hay ediciones nuevas («Guardar» vuelve).
  const [formularioGuardado, setFormularioGuardado] = useState<string | null>(null)
  // Los tees se remapearon pero falló un paso posterior: el aviso va junto al error, no se pierde.
  const [avisoDeTeesConError, setAvisoDeTeesConError] = useState<string | null>(null)
  // Con inscritos, un cambio que los afecta abre la hoja de la pantalla 13 antes de guardar.
  const [hoja, setHoja] = useState<HojaDeCambios | null>(null)
  // Guardó con «Avisar a los N»: el enlace de WhatsApp queda a la vista (abrirlo solo tras el guardado lo bloquea el navegador).
  const [avisoPorWhatsApp, setAvisoPorWhatsApp] = useState<string | null>(null)

  /**
   * Lo que cambia un paso. Estable (los pasos lo ponen en dependencias de efectos). Corregir un campo borra su error
   * (el nombre, la fecha o la cancha), como antes en cada campo.
   */
  const applyChange = useCallback((partial: TournamentConfigPartial) => {
    setConfig((c) => aplicarCambioDeLaEdicion(c, partial))
    const tocados: string[] = []
    if ('name' in partial) tocados.push(CAMPO.nombre)
    if ('date_start' in partial) tocados.push(CAMPO.fecha)
    if ('rounds' in partial) tocados.push(CAMPO.cancha)
    if ('cover_image_url' in partial) tocados.push(CAMPO.foto)
    if (tocados.length > 0) {
      setErrores((e) => (tocados.some((k) => k in e) ? Object.fromEntries(Object.entries(e).filter(([k]) => !tocados.includes(k))) : e))
    }
  }, [])

  const ed = edicionDelConfig(config)
  // «Puntos por hoyo: Propios» elegido con la tabla aún oficial (nada que guardar todavía), como en crear.
  const [puntosPropiosElegidos, setPuntosPropios] = useState(false)
  const puntosPropios = puntosPropiosElegidos || !sonPuntosOficiales(config.stableford_config?.points_table)
  const hasScores = !!tournament.has_scores
  const grupos = tournament.grupos
  // Formato, hoyos y modalidad son la estructura: se fijan apenas deja de ser borrador (un scramble anota en
  // ronda_equipos, no en hole_scores: por eso manda el estado). Todo lo que la tarjeta hereda (también la cancha y el
  // hándicap de juego) queda fijo si un inicio que falló a medias dejó tarjetas armadas: eso se dice UNA vez, arriba
  // (`motivoTarjetas`), y no en cada fila.
  const estructuraBloqueada = estructuraDelTorneoBloqueada(tournament.status, hasScores, grupos)
  const canchaBloqueada = canchaDelTorneoBloqueada(tournament.status, hasScores, grupos)
  const motivoTarjetas = motivoDeLasTarjetasArmadas(tournament.status, hasScores, grupos)
  const motivoFormatoFijo = motivoDelFormatoFijo(tournament.format, tournament.status, hasScores, grupos, juegaConLlave(tournament.bracket_mode))
  const motivoModalidadFija = motivoDeLaModalidadFija(tournament.status, hasScores, grupos)
  const motivoEquiposFijos = motivoDeLosEquiposFijos(tournament.status, hasScores, grupos)
  const motivoCanchaFija = motivoDeLaCanchaFija(tournament.status, hasScores, grupos)
  const motivoHoyosFijos = motivoDeLosHoyosFijos(tournament.status, hasScores, grupos)
  const primeraSalidaFija = !primeraSalidaEditable(tournament.status, hasScores, grupos)
  const motivoPrimeraSalidaFija = motivoDeLaPrimeraSalidaFija(tournament.status, hasScores, grupos)
  const formatos = formatosParaElegirAlEditar(tournament.format)
  // Los equipos que se renombran son los dos lados de la copa (categorías). Renombrar no mueve a nadie: cada jugador
  // sigue en su categoría (`players.category_id`).
  const equiposEditables = isMatchPlayFormat(tournament.format) && !estructuraBloqueada
  // El neto que el torneo ya tenía no se quita por el plan (el servidor solo hace el gate si cambia el juego).
  const conservaNeto = modoDeJuego(tournament.modo_juego) === 'neto'
  // Con la estructura fija lo que cuenta es lo guardado (elegir otro recorrido del club no mueve los hoyos).
  const opcionHoyos = estructuraBloqueada
    ? opcionDeHoyosActual(tournament.hole_count, tournament.hoyo_inicio ?? 1, tournament.format)
    : opcionDeHoyosActual(ed.holeCount, ed.hoyoInicio, ed.format)
  const format = estructuraBloqueada ? tournament.format : ed.format
  const modo = estructuraBloqueada ? modoDeJuego(tournament.modo_juego) : ed.modo
  // Hándicap de juego: se ve con la modalidad y el formato de la pantalla (pasar a neto en borrador lo muestra) y se
  // elige mientras el torneo no empieza y no hay tarjetas armadas (`hcpPctEditable`, la misma regla que el servidor).
  // Fijo, su fila no repite el porqué: lo dicen la Modalidad (empezado, con golpes) o el aviso de arriba (tarjetas).
  const muestraHcpPct = modo === 'neto' && formatoAdmiteHcpPct(format)
  const hcpPctFijo = !hcpPctEditable(tournament.status, hasScores, grupos)
  const hcpPctDelFormato = hcpPctSugerido(format)
  // «Si hay empate»: se elige hasta que el torneo se cierra (el UPDATE lo exige). En una base sin la columna no se
  // muestra: no habría dónde guardarlo y el torneo sigue desempatando.
  const muestraDesempate = formatoConOpcionDeDesempate(format) && tournament.desempate !== undefined
  const desempateFijo = !torneoSinCerrar(tournament.status)
  // La cancha elegida, con su nombre (el de la ficha del catálogo; la del torneo si no está en él).
  const canchaId = canchaBloqueada ? tournament.courses?.id ?? null : ed.courseId
  const canchaNombre = courses.find((c) => c.id === canchaId)?.nombre
    ?? (canchaId && canchaId === tournament.courses?.id ? tournament.courses.nombre : null)

  const hcpPctParaGuardar = () => hcpPctQueViaja({ seVe: muestraHcpPct && !hcpPctFijo, elegido: ed.hcpPct })
  /** Lo que verían los inscritos si se guarda lo que muestran los pasos. */
  const loQueQuedaria = (): LoQueVenLosInscritos => ({
    fecha: ed.dateStart, canchaId, canchaNombre, ...fichaEnElAviso(courses, canchaId),
    holeCount: opcionHoyos.holeCount, hoyoInicio: opcionHoyos.hoyoInicio, formato: format, modo,
    hcpPct: hcpPctParaGuardar() ?? base.hcpPct,
    primeraSalida: primeraSalidaFija ? base.primeraSalida : ed.firstTeeTime,
  })
  const formularioActual = JSON.stringify([
    ed.name.trim(), canchaId, format, modo, opcionHoyos.holeCount, opcionHoyos.hoyoInicio, ed.coverUrl.trim(), ed.dateStart,
    equipos.map((c) => c.name.trim()), ed.hcpPct, ed.firstTeeTime, config.stableford_config?.points_table ?? null, ed.desempate,
  ])
  /** Guardó, se quedó en la pantalla y no volvió a tocar nada: lo que sigue es avisar o volver, no guardar. */
  const sinEdicionesTrasGuardar = guardado && formularioGuardado === formularioActual

  const renombrarEquipo = (id: string, nombre: string) => {
    setEquipos((prev) => prev.map((c) => (c.id === id ? { ...c, name: nombre } : c)))
    setErrores((e) => (CAMPO.equipos in e ? Object.fromEntries(Object.entries(e).filter(([k]) => k !== CAMPO.equipos)) : e))
  }

  /** Los pasos con un error a la vista: su pestaña lleva un punto (`BarraDePasos` en modo pestañas). */
  const pasosConError = [...new Set(Object.keys(errores).map(pasoDelCampo))]

  /** Valida; con errores, lleva al primer paso que tiene uno (`pasoDelCampo`) y devuelve false. */
  const validar = (): boolean => {
    setErrorGeneral(null); setAvisoDeTeesConError(null)
    const nuevos: Record<string, string> = {}
    if (!ed.name.trim()) nuevos[CAMPO.nombre] = 'El nombre es obligatorio.'
    if (!canchaId) nuevos[CAMPO.cancha] = 'Elige una cancha de la lista.'
    if (ed.coverUrl.trim() && !esPortadaMostrable(ed.coverUrl)) nuevos[CAMPO.foto] = ERROR_ENLACE_DE_PORTADA
    if (!ed.dateStart) nuevos[CAMPO.fecha] = 'La fecha es obligatoria.'
    else {
      const errFecha = errorDeFecha(ed.dateStart, tournament)
      if (errFecha) nuevos[CAMPO.fecha] = errFecha
    }
    // La tabla propia se escribe con el formato: solo con la estructura abierta.
    const tabla = config.stableford_config?.points_table
    if (!estructuraBloqueada && isStablefordFormat(ed.format) && tabla && !esTablaStablefordValida(tabla)) {
      nuevos[CAMPO.puntos] = MENSAJE_PUNTOS_STABLEFORD_INVALIDOS
    }
    if (equiposEditables) {
      const errEquipos = errorDeLosNombresDeEquipos(equipos.map((c) => c.name))
      if (errEquipos) nuevos[CAMPO.equipos] = errEquipos
    }
    setErrores(nuevos)
    const campos = Object.keys(nuevos)
    if (campos.length === 0) return true
    // En el orden de los pasos: el primero que tiene algo por corregir.
    const orden: ClaveDePaso[] = ['basico', 'cancha', 'como']
    setPaso(orden.find((p) => campos.some((c) => pasoDelCampo(c) === p)) ?? 'basico')
    return false
  }

  const enviar = async (aviso: string | null) => {
    setLoading(true)
    try {
      const res = await fetch(`/api/torneos/${encodeURIComponent(tournament.slug)}/edicion`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: ed.name.trim(),
          courseId: canchaId!,
          // Lo que la pantalla muestra elegido (`opcionHoyos`), no el valor crudo: un 10 guardado en 18 hoyos viaja como 1.
          format, modo, holeCount: opcionHoyos.holeCount, hoyoInicio: opcionHoyos.hoyoInicio,
          coverImageUrl: ed.coverUrl.trim() || null,
          dateStart: ed.dateStart,
          ...(equiposEditables ? { equipos: equipos.map((c) => ({ id: c.id, name: c.name.trim() })) } : {}),
          hcpPct: hcpPctParaGuardar(),
          // La primera salida viaja solo si se ofrece (torneo sin empezar); null = la de la app.
          ...(primeraSalidaFija ? {} : { firstTeeTime: ed.firstTeeTime }),
          // Los puntos Stableford viajan con la estructura abierta: la propia siempre; null (la oficial) solo si la base
          // ya tiene la columna (el torneo se leyó con ella), para no romper el guardado antes de la migración.
          ...(!estructuraBloqueada && (ed.stablefordPoints || 'stableford_points' in tournament) ? { stablefordPoints: ed.stablefordPoints } : {}),
          ...(muestraDesempate && !desempateFijo ? { desempate: ed.desempate } : {}),
          candados: { estructuraBloqueada, canchaBloqueada },
        }),
      })
      const body = (await res.json().catch(() => ({}))) as { message?: string; teesSinEquivalente?: number | null }
      if (!res.ok) {
        setErrorGeneral(mensajeDelRechazo(res.status, body.message))
        if (body.teesSinEquivalente !== undefined) setAvisoDeTeesConError(avisoDeTees(body.teesSinEquivalente))
        return
      }
      const tees = avisoDeTees(body.teesSinEquivalente ?? 0)
      setBase(loQueQuedaria())
      setFormularioGuardado(formularioActual)
      // Cada guardado deja SU aviso: uno sin aviso no puede dejar a la vista el de un guardado anterior.
      setAvisoPorWhatsApp(aviso ? whatsappShareUrl(buildAvisoDeCambioDelTorneoShare({ tournamentName: ed.name.trim(), slug: tournament.slug, aviso })) : null)
      if (tees || aviso) {
        // Se queda en la pantalla: el aviso tiene que leerse (y mandarse); desde acá se va directo a Inscritos.
        setAvisoTrasGuardar(tees)
        setGuardado(true)
        return
      }
      showSuccess('Torneo actualizado', 'Los cambios quedaron guardados.')
      router.push(rutaDeRegreso(tournament.slug))
    } catch (err) {
      void captureError(err, { context: 'torneo.editar.guardar-cliente', meta: { slug: tournament.slug } })
      showError('No se guardó', 'Revisa tu señal e intenta de nuevo.')
    } finally {
      setLoading(false)
    }
  }

  /** «Guardar cambios»: valida y, si hay inscritos y el cambio los afecta, abre la hoja en vez de guardar. */
  const guardar = async () => {
    if (!validar()) return
    const laHoja = hojaDeCambios({
      antes: base, despues: loQueQuedaria(), inscritos: tournament.inscritos,
      salidasArmadas: grupos?.length ?? 0, nombreDelTorneo: ed.name.trim(),
    })
    if (laHoja) { setHoja(laHoja); return }
    await enviar(null)
  }

  /** Confirmó en la hoja: guarda, y con «Avisar» deja a mano el aviso por WhatsApp. */
  const confirmarHoja = async (avisar: boolean) => {
    const laHoja = hoja
    setHoja(null)
    await enviar(avisar && laHoja ? laHoja.aviso : null)
  }
  const cerrarHoja = () => setHoja(null)

  return {
    config, applyChange, errores, pasosConError, paso, setPaso, format, formatos, modo, conservaNeto,
    motivoModalidadFija, motivoEquiposFijos, equipos, renombrarEquipo, equiposEditables,
    opcionHoyos, avisoDeTeesConError, loading, guardar, canchaNombre, canchaId,
    estructuraBloqueada, motivoFormatoFijo, canchaBloqueada, motivoCanchaFija, motivoHoyosFijos, motivoTarjetas, hasScores, errorGeneral, avisoTrasGuardar,
    puntosPropios, setPuntosPropios, tablaGuardada: tablaStablefordDelTorneo(tournament),
    primeraSalidaFija, motivoPrimeraSalidaFija, muestraHcpPct, hcpPctFijo, muestraDesempate, desempateFijo, desempate: ed.desempate, hcpPct: ed.hcpPct, hcpPctDelFormato, hoja, confirmarHoja, cerrarHoja, avisoPorWhatsApp, guardado, sinEdicionesTrasGuardar,
  }
}
