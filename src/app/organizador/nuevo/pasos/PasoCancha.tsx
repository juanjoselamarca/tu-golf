'use client'

// src/app/organizador/nuevo/pasos/PasoCancha.tsx
//
// Paso 2 de 3, «Cancha» (diseño v4, pantalla 2). Con una ronda:
// - la tarjeta del club (escudo, nombre oficial, ciudad) con «Cambiar», que abre el buscador; sin cancha, el buscador
//   abierto y con el cursor. La cancha de su último torneo llega propuesta con la píldora «sugerido».
// - «Hoyos»: 18 / 9; con 9, «¿Qué nueve?»: Front 9 · Out / Back 9 · In (`nuevesParaElegir`, el mismo nombre del selector
//   de rondas y de «Editar torneo»). La vuelta solo donde el motor la juega (`puedeSalirPorElDiez`: bola compartida); en
//   otro formato el botón se ve deshabilitado y dice en él mismo por qué.
// - club de varios recorridos (pantalla 11): la tarjeta dice «N recorridos» y abajo se elige la cancha (Antigua / Nueva
//   / Combinar) y, al combinar, el recorrido de cada nueve (`OpcionesDeRecorrido`, `recorridosDelClub`).
// - el tee no se elige acá: sale de la categoría de cada jugador o del que se le asigne al inscribirlo.
// Con más de una ronda (torneo de varios días), la lista de rondas de siempre (`RondasSection`).
// «Editar torneo» usa este mismo paso (`edicion`): sin «+ Agregar ronda» (las rondas no se editan ahí), los hoyos fijos
// con su motivo cuando la estructura ya no se cambia, y la fila del tee que lleva a Inscritos en vez de la nota.

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import CourseSelector from '@/components/CourseSelector'
import { recordarCanchaReciente } from '@/hooks/useCanchasGuardadas'
import type { TournamentConfig } from '@/lib/draft/types'
import type { RoundConfig } from '@/lib/draft/types'
import { aplicarCambioDeRonda, nuevaRondaDesde } from '@/lib/draft/rounds-defaults'
import { hoyoDeSalidaEfectivo } from '@/golf/torneo/tarjeta-del-grupo'
import { nuevesParaElegir } from '@/golf/torneo/opciones-de-hoyos'
import { excedeRondasDeTorneo } from '@/golf/tournament-rounds'
import { recorridosDelClub, seOfreceEnTorneo } from '@/golf/courses/recorridos-del-club'
import { SHARED_BALL_FORMAT_KEYS } from '@/golf/formats'
import { formatLabel } from '@/golf/core/rules'
import { unirNombres } from '@/golf/ronda-libre/juego-en-vivo'
import { clubOficial, monogramaDelClub } from '@/golf/courses/club-oficial'
import { logoDelClub } from '@/golf/courses/logos-de-clubes'
import { EscudoDelClub } from '@/components/mi-golf/resumen/piezas'
import { PildoraSugerido } from '@/components/PildoraSugerido'
import type { ApplyChangeManual } from '../hooks/useDraftActions'
import type { CourseOption } from '../types'
import { RondasSection } from '../sections/RondasSection'
import { AvisosDeLaCancha } from '../components/AvisosDeLaCancha'
import { InlineFieldError, useFieldErrors } from '../components/InlineFieldError'
import { addBtnStyle } from '../styles'
import { OpcionesDeRecorrido } from './OpcionesDeRecorrido'
import {
  ayudaPasoStyle, grupoPasoStyle, opcionSueltaStyle, opcionesSueltasStyle, tituloDeGrupoStyle,
} from './estilos'
import { FONT_SIZE } from '@/lib/font-size'

/** Los formatos que pueden salir por el 10 (bola compartida, `puedeSalirPorElDiez`), con su nombre: «Scramble y Foursome». */
const FORMATOS_POR_EL_DIEZ = unirNombres(SHARED_BALL_FORMAT_KEYS.map((k) => formatLabel(k)))

/** Lo que cambia al editar un torneo ya creado. */
export interface PasoCanchaEnEdicion {
  /** Los hoyos fijos (con su motivo) en lugar de «Hoyos» y «¿Qué nueve?»; null si se pueden cambiar. */
  hoyosFijos: ReactNode | null
  /** La fila del tee (cómo se asigna, con el enlace a Inscritos), en lugar de la nota. */
  tee: ReactNode
}

export function PasoCancha({ config, applyChange, courses, sugerida, edicion }: {
  config: TournamentConfig
  applyChange: ApplyChangeManual
  courses: CourseOption[]
  /** La cancha que está puesta la propuso la app (su último torneo) y no la ha cambiado: píldora «sugerido». */
  sugerida: boolean
  edicion?: PasoCanchaEnEdicion
}) {
  const rounds = config.rounds ?? []
  // Una sola ronda es el caso del diseño v4; con varias (o ninguna, un borrador viejo) va la lista de rondas, que
  // tiene «+ Agregar ronda».
  if (rounds.length !== 1) {
    return <RondasSection config={config} applyChange={applyChange} courses={courses} />
  }
  return <UnaRonda config={config} applyChange={applyChange} courses={courses} sugerida={sugerida} edicion={edicion} />
}

function UnaRonda({ config, applyChange, courses, sugerida, edicion }: {
  config: TournamentConfig
  applyChange: ApplyChangeManual
  courses: CourseOption[]
  sugerida: boolean
  edicion?: PasoCanchaEnEdicion
}) {
  const rounds = config.rounds
  const ronda = rounds[0]
  const cancha = useMemo(() => courses.find((c) => c.id === ronda?.course_id) ?? null, [courses, ronda?.course_id])
  const recorridos = useMemo(() => recorridosDelClub(courses, ronda?.course_id), [courses, ronda?.course_id])
  const [buscando, setBuscando] = useState(!ronda?.course_id)
  /** Tocó el Back 9 deshabilitado: se le dice qué hacer para jugarlo. */
  const [porQue, setPorQue] = useState(false)
  const fieldError = useFieldErrors()
  const errorCancha = fieldError('rounds.0.course_id')

  // Sin cancha (o al tocar «Cambiar»), el cursor queda en el buscador: escribir es lo único que falta.
  useEffect(() => {
    if (!buscando) return
    document.querySelector<HTMLInputElement>('#r-course-0 input[aria-label="Buscar cancha"]')?.focus({ preventScroll: true })
  }, [buscando])

  // Un borrador que ya llega combinando dos nueves a 9 hoyos por el 10 (un torneo duplicado, uno de antes de esta
  // pantalla): la fila «Recorrido» muestra el Front 9 de la ficha, así que se juega por el 1, como se ve. En «Editar
  // torneo» no: lo guardado manda y abrir el paso no puede cambiarlo solo (revisión Fable 11b).
  const combinaPorElDiez = !edicion && recorridos?.eleccion.tipo === 'combinar' && ronda?.hole_count === 9 && ronda.hoyo_inicio === 10
  useEffect(() => {
    if (combinaPorElDiez) applyChange({ rounds: aplicarCambioDeRonda(rounds, 0, { hoyo_inicio: 1 }) })
  }, [combinaPorElDiez, applyChange, rounds])

  // Al salir del paso, la ficha con que quedó (la del club elegido de paso no se guardó) va a las recientes del selector.
  const fichaFinal = useRef<string | null>(null)
  fichaFinal.current = ronda?.course_id ?? null
  useEffect(() => () => { if (fichaFinal.current) recordarCanchaReciente(courses, fichaFinal.current) }, [courses])

  // El atajo de club del selector solo si este paso ofrece TODAS sus fichas: cada una está en el catálogo y cae en una
  // cancha o combinación del club (la de damas cae en la de varones de su recorrido; la búsqueda puede traer solo la de
  // damas). Si alguna no (otro catálogo, de baja, recorrido hijo: recorridosDelClub la conserva solo si ya es la
  // elegida), el club se abre con su lista, como antes.
  const clubSeOfreceEntero = (fichaIds: string[]) =>
    fichaIds.length > 0 &&
    fichaIds.every((id) => {
      const ficha = courses.find((c) => c.id === id)
      return ficha != null && seOfreceEnTorneo(ficha) && recorridosDelClub(courses, id) != null
    })

  if (!ronda) return null
  const cambiar = (patch: Partial<RoundConfig>) => applyChange({ rounds: aplicarCambioDeRonda(rounds, 0, patch) })
  // Una sola puerta para cambiar de ficha (buscador, favoritas, recientes, club o fila de recorridos): si la nueva es
  // una combinación de nueves y se juegan 9, sale por el 1 (se juega el recorrido que muestra la fila).
  // En «Editar torneo» con los hoyos fijos, la salida no se mueve: cambia solo la ficha.
  const cambiarCancha = (courseId: string) => {
    const combinada = recorridosDelClub(courses, courseId)?.eleccion.tipo === 'combinar'
    cambiar(combinada && ronda.hole_count === 9 && !edicion?.hoyosFijos ? { course_id: courseId, hoyo_inicio: 1 } : { course_id: courseId })
  }
  const salida = hoyoDeSalidaEfectivo(ronda.hoyo_inicio, ronda.hole_count, config.format)
  const nueves = nuevesParaElegir(config.format)
  // Dos nueves combinados: con 9 hoyos se juega el Front 9 de la ficha (el recorrido que eligió), por el 1. En «Editar
  // torneo» lo guardado puede salir por el 10: se juega la vuelta de la ficha, y elegir otro nueve lo conserva.
  const combinando = recorridos?.eleccion.tipo === 'combinar'
  const porElDiez = combinando && ronda.hole_count === 9 && salida === 10
  const elegirRecorrido = (courseId: string) => (porElDiez ? cambiar({ course_id: courseId }) : cambiarCancha(courseId))

  return (
    <div style={grupoPasoStyle}>
      <div id="r-course-0" style={columnaStyle}>
        {buscando || !ronda.course_id ? (
          <>
            <div style={filaDelTituloStyle}>
              <span style={tituloDeGrupoStyle}>Cancha</span>
              {/* Tocó «Cambiar» por error: vuelve a la cancha que tenía, sin buscar. */}
              {ronda.course_id && (
                <button type="button" style={botonCancelarStyle} onClick={() => setBuscando(false)}>Cancelar</button>
              )}
            </div>
            <CourseSelector
              conGenero={false}
              elegirClub={clubSeOfreceEntero}
              initialValue=""
              onSelect={(course) => {
                if (!course.id) { cambiar({ course_id: course.id }); return }
                cambiarCancha(course.id)
                setBuscando(false)
              }}
            />
          </>
        ) : (
          <TarjetaDelClub
            nombre={cancha?.nombre ?? null}
            clubIdFedegolf={cancha?.fedegolfClubId ?? null}
            ciudad={cancha?.ciudad ?? null}
            recorridos={recorridos ? { club: recorridos.club, cuantos: recorridos.cuantos } : null}
            sugerida={sugerida}
            onCambiar={() => setBuscando(true)}
          />
        )}
        <InlineFieldError state={errorCancha} />
        <AvisosDeLaCancha cancha={cancha} hoyos={ronda.hole_count} />
      </div>

      {edicion?.hoyosFijos ?? <div style={columnaStyle} role="group" aria-labelledby="r-hoyos-titulo">
        <span id="r-hoyos-titulo" style={tituloDeGrupoStyle}>Hoyos</span>
        <div style={opcionesSueltasStyle}>
          {([18, 9] as const).map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={ronda.hole_count === n}
              style={opcionSueltaStyle(ronda.hole_count === n)}
              // 18 sale siempre por el 1; 9 conserva el nueve que ya estaba (si el formato lo puede jugar). Tocar el que ya
              // está marcado no hace nada: no puede pasar un 10 guardado al 1 (revisión Fable 11b).
              onClick={() => ronda.hole_count !== n && cambiar(n === 18 || combinando ? { hole_count: n, hoyo_inicio: 1 } : { hole_count: 9, hoyo_inicio: hoyoDeSalidaEfectivo(ronda.hoyo_inicio, 9, config.format) })}
            >
              {n} hoyos
            </button>
          ))}
        </div>
      </div>}

      {recorridos && (
        <OpcionesDeRecorrido
          recorridos={recorridos}
          hoyos={ronda.hole_count}
          porElDiez={porElDiez}
          onElegir={elegirRecorrido}
        />
      )}

      {!edicion?.hoyosFijos && ronda.hole_count === 9 && !combinando && (
        <div style={columnaStyle} role="group" aria-labelledby="r-nueve-titulo">
          <span id="r-nueve-titulo" style={tituloDeGrupoStyle}>¿Qué nueve?</span>
          <div style={opcionesSueltasStyle}>
            {nueves.map(({ hoyoInicio: h, label, posible }) => (
              <button
                key={h}
                type="button"
                aria-pressed={salida === h}
                aria-disabled={!posible || undefined}
                style={opcionSueltaStyle(salida === h, !posible)}
                onClick={() => { if (posible) cambiar({ hoyo_inicio: h }); else setPorQue(true) }}
              >
                {label}
                {/* El porqué va en el botón mismo: abajo, en otro párrafo, remitía a un paso que todavía no se ve. */}
                {!posible && <span style={porQueStyle}>Solo {FORMATOS_POR_EL_DIEZ}</span>}
              </button>
            ))}
          </div>
          {porQue && nueves.some((n) => !n.posible) && (
            <p role="status" style={ayudaPasoStyle}>Por ahora el Back 9 se juega solo en {FORMATOS_POR_EL_DIEZ}. Si eliges uno de esos formatos, vuelve y márcalo.</p>
          )}
        </div>
      )}

      {edicion ? edicion.tee : <p style={ayudaPasoStyle}>El tee no va acá: sale de la categoría de cada jugador o del que le asignes al inscribirlo.</p>}

      {/* Torneo de varios días: suma una ronda y se pasa a la lista de rondas. */}
      {!edicion && !excedeRondasDeTorneo(rounds.length + 1) && (
        <button type="button" style={{ ...addBtnStyle, alignSelf: 'flex-start' }} onClick={() => applyChange({ rounds: [...rounds, nuevaRondaDesde(rounds)] })}>
          + Agregar ronda
        </button>
      )}
    </div>
  )
}

function TarjetaDelClub({ nombre, clubIdFedegolf, ciudad, recorridos, sugerida, onCambiar }: {
  nombre: string | null
  clubIdFedegolf: number | null
  ciudad: string | null
  /** Club de varios recorridos: la tarjeta es del club («5 recorridos»); la cancha se elige abajo. */
  recorridos: { club: string; cuantos: number } | null
  sugerida: boolean
  onCambiar: () => void
}) {
  // Nombre oficial FedeGolf del club (nunca recortado) y su escudo; sin logo cargado, el monograma.
  const club = clubOficial(nombre, { clubIdFedegolf })
  const titulo = recorridos ? recorridos.club : club.recorrido ? `${club.nombre} · ${club.recorrido}` : club.nombre
  const detalle = recorridos ? `${recorridos.cuantos} recorridos` : ciudad
  return (
    <div style={tarjetaStyle} data-testid="paso-cancha-club">
      <EscudoDelClub club={{ logo: logoDelClub(club), monograma: monogramaDelClub(club.nombre) }} />
      <div style={textoTarjetaStyle}>
        <span style={nombreClubStyle}>{titulo || 'Cancha elegida'}</span>
        {(detalle || sugerida) && (
          <span style={ciudadStyle}>
            {detalle}
            {sugerida && <PildoraSugerido />}
          </span>
        )}
      </div>
      <button type="button" style={cambiarStyle} onClick={onCambiar} aria-label={`Cambiar la cancha (${titulo})`}>
        Cambiar
      </button>
    </div>
  )
}

const columnaStyle: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 10 }
/** La segunda línea del Back 9 deshabilitado: por qué no se puede, en el botón mismo. */
const porQueStyle: React.CSSProperties = { display: 'block', marginTop: 2, fontSize: FONT_SIZE.caption, fontWeight: 400 }

const tarjetaStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 14,
  minHeight: 80,
  padding: '12px 8px 12px 16px',
  borderRadius: 16,
  border: '2px solid var(--brand-gold)',
  background: 'var(--input-bg, var(--bg-surface))',
}

const textoTarjetaStyle: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 2, flex: 1, minWidth: 0 }

const nombreClubStyle: React.CSSProperties = { fontSize: FONT_SIZE.h2, fontWeight: 600, color: 'var(--text)', overflowWrap: 'anywhere' }

const ciudadStyle: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, fontSize: FONT_SIZE.body, color: 'var(--text-2)' }

const cambiarStyle: React.CSSProperties = {
  appearance: 'none',
  flex: 'none',
  minHeight: 44,
  minWidth: 44,
  padding: '0 10px',
  border: 'none',
  background: 'transparent',
  color: 'var(--brand-on-bg)',
  fontFamily: 'inherit',
  fontSize: FONT_SIZE.body,
  fontWeight: 700,
  cursor: 'pointer',
}

const filaDelTituloStyle: React.CSSProperties = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }

/** «Cancelar» del buscador: el mismo botón de texto que «Cambiar», sin margen extra. */
const botonCancelarStyle: React.CSSProperties = { ...cambiarStyle, marginRight: -10 }
