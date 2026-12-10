'use client'

// Estado y guardado de «Editar torneo». La pantalla solo pinta (regla «el que toca, ordena»).

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase'
import { useToast } from '@/hooks/useToast'
import { useFormErrors } from '@/hooks/useFormErrors'
import { opcionDeHoyosActual } from '@/golf/torneo/opciones-de-hoyos'
import { rutaPanelDelTorneo } from '@/golf/torneo/entrada-del-evento'
import { formatosParaElegirAlEditar, motivoDelFormatoFijo } from '@/golf/torneo/edicion-del-torneo'
import {
  estructuraDelTorneoBloqueada, guardarEdicionDelTorneo, type CanchaParaEditar, type TorneoDelFormularioDeEdicion,
} from '@/lib/data/tournaments/editar-torneo'

export type TorneoParaEditar = Pick<TorneoDelFormularioDeEdicion,
  'id' | 'name' | 'slug' | 'format' | 'modo_juego' | 'hole_count' | 'hoyo_inicio' | 'date_start' | 'date_end'
  | 'total_rounds' | 'cover_image_url' | 'courses' | 'status' | 'categorias'>
  & { has_scores?: boolean }

/** Se vuelve a Preparar: de ahí se llega («Editar torneo» en el resumen). */
export const rutaDeRegreso = (slug: string) => rutaPanelDelTorneo(slug, 'preparar')

export function useEditarTorneo(tournament: TorneoParaEditar) {
  const router = useRouter()
  const { showError, showSuccess } = useToast()
  const { fieldError, setFieldError, clearAll } = useFormErrors()

  const [name, setName] = useState(tournament.name)
  const [courseSearch, setCourseSearch] = useState(tournament.courses?.nombre || '')
  const [selectedCourse, setSelectedCourse] = useState<CanchaParaEditar | null>(
    tournament.courses ? { id: tournament.courses.id, nombre: tournament.courses.nombre, ciudad: null } : null,
  )
  const [format, setFormat] = useState(tournament.format)
  const [holeCount, setHoleCount] = useState(tournament.hole_count)
  const [hoyoInicio, setHoyoInicio] = useState<number | null>(tournament.hoyo_inicio ?? 1)
  const [dateValue, setDateValue] = useState(tournament.date_start ?? '')
  const [coverUrl, setCoverUrl] = useState(tournament.cover_image_url || '')
  const [loading, setLoading] = useState(false)

  const hasScores = !!tournament.has_scores
  // Formato y hoyos son la estructura: se fijan apenas deja de ser borrador (un scramble anota en ronda_equipos, no
  // en hole_scores: por eso manda el estado).
  const estructuraBloqueada = estructuraDelTorneoBloqueada(tournament.status, hasScores)
  const motivoFormatoFijo = motivoDelFormatoFijo(tournament.format, tournament.status, hasScores)
  const formatos = formatosParaElegirAlEditar(tournament.format)
  // La cancha se bloquea recién cuando el torneo empezó: ahí sus tarjetas ya nacieron sobre ella (LB-21).
  const canchaBloqueada = hasScores || (tournament.status != null && tournament.status !== 'draft' && tournament.status !== 'open')
  const opcionHoyos = opcionDeHoyosActual(holeCount, hoyoInicio, format)
  const varias = (tournament.total_rounds ?? 1) > 1

  const elegirCancha = (c: CanchaParaEditar) => { setSelectedCourse(c); setCourseSearch(c.nombre); clearAll() }
  const buscarCancha = (texto: string) => { setCourseSearch(texto); setSelectedCourse(null) }
  const elegirHoyos = (o: { holeCount: number; hoyoInicio: number }) => { setHoleCount(o.holeCount); setHoyoInicio(o.hoyoInicio) }
  const cambiarNombre = (v: string) => { setName(v); if (fieldError('name')) clearAll() }
  const cambiarFecha = (v: string) => { setDateValue(v); if (fieldError('date')) clearAll() }

  const guardar = async () => {
    clearAll()
    let conErrores = false
    if (!name.trim()) { setFieldError('name', 'El nombre es obligatorio.'); conErrores = true }
    if (!selectedCourse) { setFieldError('course', 'Elige una cancha de la lista.'); conErrores = true }
    if (!dateValue) { setFieldError('date', 'La fecha es obligatoria.'); conErrores = true }
    // Con varias rondas, sus fechas viven en cada ronda: la primera no puede quedar después de la última.
    else if (varias && tournament.date_end && dateValue > tournament.date_end) {
      setFieldError('date', 'La fecha no puede quedar después de la última ronda.'); conErrores = true
    }
    if (conErrores) return

    setLoading(true)
    const ok = await guardarEdicionDelTorneo(createClient(), tournament.id, {
      name: name.trim(),
      courseId: selectedCourse!.id,
      format, holeCount, hoyoInicio,
      coverImageUrl: coverUrl.trim() || null,
      dateStart: dateValue,
      totalRounds: tournament.total_rounds,
    })
    if (!ok) {
      showError('No se guardó', 'Revisa tu señal e intenta de nuevo.')
      setLoading(false)
      return
    }
    showSuccess('Torneo actualizado', 'Los cambios quedaron guardados.')
    router.push(rutaDeRegreso(tournament.slug))
  }

  return {
    name, cambiarNombre, courseSearch, buscarCancha, selectedCourse, elegirCancha, format, setFormat, formatos,
    opcionHoyos, elegirHoyos, dateValue, cambiarFecha, coverUrl, setCoverUrl, loading, fieldError, guardar,
    estructuraBloqueada, motivoFormatoFijo, canchaBloqueada, hasScores,
  }
}
