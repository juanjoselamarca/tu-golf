'use client'

// Estado y guardado de «Editar torneo». La pantalla solo pinta (regla «el que toca, ordena»). Se guarda por
// `PATCH /api/torneos/[slug]/edicion`: el gate de plan de la modalidad y el guard de estado viven en el servidor.

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useToast } from '@/hooks/useToast'
import { useFormErrors } from '@/hooks/useFormErrors'
import { useAccesoNeto } from '@/hooks/useAccesoNeto'
import { modoDeJuego, type ModoJuego } from '@/golf/core/rules'
import { netoBloqueadoPorPlan } from '@/golf/billing/modo-por-plan'
import type { NetoFeature } from '@/golf/billing/plans'
import { opcionDeHoyosActual } from '@/golf/torneo/opciones-de-hoyos'
import { rutaPanelDelTorneo } from '@/golf/torneo/entrada-del-evento'
import {
  errorDeLaFechaDeInicio, errorDeLosNombresDeEquipos, formatosParaElegirAlEditar, hcpPctEditable, motivoDeLaCanchaFija, motivoDeLaModalidadFija,
  motivoDeLasTarjetasArmadas, motivoDeLosEquiposFijos, motivoDeLosHoyosFijos, motivoDelFormatoFijo,
} from '@/golf/torneo/edicion-del-torneo'
import { HCP_PCT_DEFAULT, esHcpPctValido, formatoAdmiteHcpPct, hcpPctSugerido, type HcpPct } from '@/golf/core/playing-handicap'
import { isMatchPlayFormat } from '@/golf/formats'
import { captureError } from '@/lib/error-tracking'
import { hojaDeCambios, type HojaDeCambios, type LoQueVenLosInscritos } from '@/golf/torneo/cambios-para-los-inscritos'
import { buildAvisoDeCambioDelTorneoShare } from '@/golf/share/payload'
import { whatsappShareUrl } from '@/golf/share/whatsapp'
import {
  canchaDelTorneoBloqueada, estructuraDelTorneoBloqueada, type CanchaParaEditar, type TorneoDelFormularioDeEdicion,
} from '@/lib/data/tournaments/editar-torneo'

export type TorneoParaEditar = Pick<TorneoDelFormularioDeEdicion,
  'id' | 'name' | 'slug' | 'format' | 'modo_juego' | 'hcp_pct' | 'hole_count' | 'hoyo_inicio' | 'date_start' | 'date_end'
  | 'total_rounds' | 'fecha_ronda_2' | 'tees_etiqueta' | 'cover_image_url' | 'courses' | 'status' | 'categorias' | 'grupos' | 'inscritos'>
  & { has_scores?: boolean }

/** Lo que ven los inscritos tal como está guardado (el «antes» de la hoja de cambios). */
export function loGuardado(t: TorneoParaEditar): LoQueVenLosInscritos {
  const hoyos = opcionDeHoyosActual(t.hole_count, t.hoyo_inicio ?? 1, t.format)
  return {
    fecha: t.date_start, canchaId: t.courses?.id ?? null, canchaNombre: t.courses?.nombre ?? null,
    holeCount: hoyos.holeCount, hoyoInicio: hoyos.hoyoInicio, formato: t.format, modo: modoDeJuego(t.modo_juego), hcpPct: t.hcp_pct,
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
 * El % que la pantalla muestra elegido al abrir: el GUARDADO, aunque el torneo sea gross (al pasar a neto es el que
 * juega: gross no lo pisa). Uno fuera de las opciones juega al 100 (`hcpPctDelTorneo`) y así se muestra.
 */
export function hcpPctAlAbrir(guardado: number | null | undefined): HcpPct {
  return esHcpPctValido(guardado) ? guardado : HCP_PCT_DEFAULT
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

export function useEditarTorneo(tournament: TorneoParaEditar) {
  const router = useRouter()
  const { showError, showSuccess } = useToast()
  const { fieldError, setFieldError, clearAll } = useFormErrors()
  const accesoNeto = useAccesoNeto()

  const [name, setName] = useState(tournament.name)
  const [courseSearch, setCourseSearch] = useState(tournament.courses?.nombre || '')
  const [selectedCourse, setSelectedCourse] = useState<CanchaParaEditar | null>(
    tournament.courses ? { id: tournament.courses.id, nombre: tournament.courses.nombre, ciudad: null } : null,
  )
  const [format, setFormat] = useState(tournament.format)
  const [modo, setModo] = useState<ModoJuego>(modoDeJuego(tournament.modo_juego))
  const [equipos, setEquipos] = useState(tournament.categorias)
  const [holeCount, setHoleCount] = useState(tournament.hole_count)
  const [hoyoInicio, setHoyoInicio] = useState<number | null>(tournament.hoyo_inicio ?? 1)
  const [hcpPct, setHcpPct] = useState<HcpPct>(hcpPctAlAbrir(tournament.hcp_pct))
  const [dateValue, setDateValue] = useState(tournament.date_start ?? '')
  const [coverUrl, setCoverUrl] = useState(tournament.cover_image_url || '')
  const [loading, setLoading] = useState(false)
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null)
  const [avisoTrasGuardar, setAvisoTrasGuardar] = useState<string | null>(null)
  // Guardó y se quedó en la pantalla (hay un aviso de tees o de WhatsApp que leer).
  const [guardado, setGuardado] = useState(false)
  // Lo que ven los inscritos tal como está guardado: el «antes» de la hoja (el % viaja siempre que el control se ve). Parte del
  // servidor y se renueva con cada guardado OK (quedarse en la pantalla y volver a guardar compara contra lo último).
  const [base, setBase] = useState<LoQueVenLosInscritos>(() => loGuardado(tournament))
  // El formulario tal como se guardó la última vez: si difiere del actual, hay ediciones nuevas («Guardar» vuelve).
  const [formularioGuardado, setFormularioGuardado] = useState<string | null>(null)
  // Los tees se remapearon pero falló un paso posterior: el aviso va junto al error, no se pierde.
  const [avisoDeTeesConError, setAvisoDeTeesConError] = useState<string | null>(null)
  // Con inscritos, un cambio que los afecta abre la hoja de la pantalla 13 antes de guardar.
  const [hoja, setHoja] = useState<HojaDeCambios | null>(null)
  // Guardó con «Avisar a los N»: el enlace de WhatsApp queda a la vista (abrirlo solo tras el guardado lo bloquea el navegador).
  const [avisoPorWhatsApp, setAvisoPorWhatsApp] = useState<string | null>(null)

  const hasScores = !!tournament.has_scores
  const grupos = tournament.grupos
  // Formato, hoyos y modalidad son la estructura: se fijan apenas deja de ser borrador (un scramble anota en
  // ronda_equipos, no en hole_scores: por eso manda el estado). Todo lo que la tarjeta hereda (también la cancha y el
  // hándicap de juego) queda fijo si un inicio que falló a medias dejó tarjetas armadas: eso se dice UNA vez, arriba
  // (`motivoTarjetas`), y no en cada fila.
  const estructuraBloqueada = estructuraDelTorneoBloqueada(tournament.status, hasScores, grupos)
  const canchaBloqueada = canchaDelTorneoBloqueada(tournament.status, hasScores, grupos)
  const motivoTarjetas = motivoDeLasTarjetasArmadas(tournament.status, hasScores, grupos)
  const motivoFormatoFijo = motivoDelFormatoFijo(tournament.format, tournament.status, hasScores, grupos)
  const motivoModalidadFija = motivoDeLaModalidadFija(tournament.status, hasScores, grupos)
  const motivoEquiposFijos = motivoDeLosEquiposFijos(tournament.status, hasScores, grupos)
  const motivoCanchaFija = motivoDeLaCanchaFija(tournament.status, hasScores, grupos)
  const motivoHoyosFijos = motivoDeLosHoyosFijos(tournament.status, hasScores, grupos)
  const formatos = formatosParaElegirAlEditar(tournament.format)
  // Los equipos que se renombran son los dos lados de la copa (categorías). Renombrar no mueve a nadie: cada jugador
  // sigue en su categoría (`players.category_id`).
  const equiposEditables = isMatchPlayFormat(tournament.format) && !estructuraBloqueada
  // Mientras el plan carga no se bloquea: el servidor es la autoridad. El neto que el torneo ya tenía no se quita.
  const planPermite = (f: NetoFeature) => accesoNeto.loading || accesoNeto.puedeUsar(f)
  const netoBloqueado = netoBloqueadoPorPlan(format, planPermite) && modoDeJuego(tournament.modo_juego) !== 'neto'
  const opcionHoyos = opcionDeHoyosActual(holeCount, hoyoInicio, format)
  // Hándicap de juego: se ve con la modalidad y el formato de la pantalla (pasar a neto en borrador lo muestra) y se
  // elige mientras el torneo no empieza y no hay tarjetas armadas (`hcpPctEditable`, la misma regla que el servidor).
  // Fijo, su fila no repite el porqué: lo dicen la Modalidad (empezado, con golpes) o el aviso de arriba (tarjetas).
  const muestraHcpPct = modo === 'neto' && formatoAdmiteHcpPct(format)
  const hcpPctFijo = !hcpPctEditable(tournament.status, hasScores, grupos)
  const hcpPctDelFormato = hcpPctSugerido(format)

  const hcpPctParaGuardar = () => hcpPctQueViaja({ seVe: muestraHcpPct && !hcpPctFijo, elegido: hcpPct })
  /** Lo que verían los inscritos si se guarda lo que muestra la pantalla. */
  const loQueQuedaria = (): LoQueVenLosInscritos => ({
    fecha: dateValue, canchaId: selectedCourse?.id ?? null, canchaNombre: selectedCourse?.nombre ?? null,
    holeCount: opcionHoyos.holeCount, hoyoInicio: opcionHoyos.hoyoInicio, formato: format, modo,
    hcpPct: hcpPctParaGuardar() ?? base.hcpPct,
  })
  const formularioActual = JSON.stringify([
    name.trim(), selectedCourse?.id ?? null, format, modo, opcionHoyos.holeCount, opcionHoyos.hoyoInicio, coverUrl.trim(), dateValue,
    equipos.map((c) => c.name.trim()), hcpPct,
  ])
  /** Guardó, se quedó en la pantalla y no volvió a tocar nada: lo que sigue es avisar o volver, no guardar. */
  const sinEdicionesTrasGuardar = guardado && formularioGuardado === formularioActual

  const limpiar = () => { clearAll(); setErrorGeneral(null); setAvisoDeTeesConError(null) }
  const elegirCancha = (c: CanchaParaEditar) => { setSelectedCourse(c); setCourseSearch(c.nombre); limpiar() }
  const buscarCancha = (texto: string) => { setCourseSearch(texto); setSelectedCourse(null) }
  const elegirHoyos = (o: { holeCount: number; hoyoInicio: number }) => { setHoleCount(o.holeCount); setHoyoInicio(o.hoyoInicio) }
  const cambiarNombre = (v: string) => { setName(v); if (fieldError('name')) clearAll() }
  const cambiarFecha = (v: string) => { setDateValue(v); if (fieldError('date')) clearAll() }
  const renombrarEquipo = (id: string, nombre: string) => {
    setEquipos((prev) => prev.map((c) => (c.id === id ? { ...c, name: nombre } : c)))
    if (fieldError('equipos')) clearAll()
  }

  const validar = (): boolean => {
    limpiar()
    let conErrores = false
    if (!name.trim()) { setFieldError('name', 'El nombre es obligatorio.'); conErrores = true }
    if (!selectedCourse) { setFieldError('course', 'Elige una cancha de la lista.'); conErrores = true }
    if (!dateValue) { setFieldError('date', 'La fecha es obligatoria.'); conErrores = true }
    else {
      const errFecha = errorDeFecha(dateValue, tournament)
      if (errFecha) { setFieldError('date', errFecha); conErrores = true }
    }
    if (equiposEditables) {
      const errEquipos = errorDeLosNombresDeEquipos(equipos.map((c) => c.name))
      if (errEquipos) { setFieldError('equipos', errEquipos); conErrores = true }
    }
    return !conErrores
  }

  const enviar = async (aviso: string | null) => {
    setLoading(true)
    try {
      const res = await fetch(`/api/torneos/${encodeURIComponent(tournament.slug)}/edicion`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          courseId: selectedCourse!.id,
          // Lo que la pantalla muestra elegido (`opcionHoyos`), no el valor crudo: un 10 guardado en 18 hoyos viaja como 1.
          format, modo, holeCount: opcionHoyos.holeCount, hoyoInicio: opcionHoyos.hoyoInicio,
          coverImageUrl: coverUrl.trim() || null,
          dateStart: dateValue,
          ...(equiposEditables ? { equipos: equipos.map((c) => ({ id: c.id, name: c.name.trim() })) } : {}),
          hcpPct: hcpPctParaGuardar(),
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
      setAvisoPorWhatsApp(aviso ? whatsappShareUrl(buildAvisoDeCambioDelTorneoShare({ tournamentName: name.trim(), slug: tournament.slug, aviso })) : null)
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
      salidasArmadas: grupos?.length ?? 0, nombreDelTorneo: name.trim(),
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
    name, cambiarNombre, courseSearch, buscarCancha, selectedCourse, elegirCancha, format, setFormat, formatos,
    modo, setModo, netoBloqueado, motivoModalidadFija, motivoEquiposFijos, equipos, renombrarEquipo, equiposEditables,
    opcionHoyos, elegirHoyos, avisoDeTeesConError, dateValue, cambiarFecha, coverUrl, setCoverUrl, loading, fieldError, guardar,
    estructuraBloqueada, motivoFormatoFijo, canchaBloqueada, motivoCanchaFija, motivoHoyosFijos, motivoTarjetas, hasScores, errorGeneral, avisoTrasGuardar,
    muestraHcpPct, hcpPctFijo, hcpPct, setHcpPct, hcpPctDelFormato, hoja, confirmarHoja, cerrarHoja, avisoPorWhatsApp, guardado, sinEdicionesTrasGuardar,
  }
}
