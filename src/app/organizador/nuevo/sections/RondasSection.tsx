'use client'

// src/app/organizador/nuevo/sections/RondasSection.tsx
//
// Sección "Rondas": lista editable de config.rounds.
//
// Cada ronda puede jugarse en una cancha distinta (decisión PM 25-sep-2026).
// Los defaults (la ronda nueva precarga la cancha de la ronda 1 y la sigue
// hasta que el organizador la cambie a mano) viven en
// `@/lib/draft/rounds-defaults`, puros y testeados. Los límites de fecha salen
// de la MISMA fuente que valida el servidor (`@/golf/tournament-fechas`).

import { useMemo } from 'react'
import CourseSelector from '@/components/CourseSelector'
import type { ApplyChangeManual } from '../hooks/useDraftActions'
import type { TournamentConfig, RoundConfig } from '@/lib/draft/types'
import { aplicarCambioDeRonda, nuevaRondaDesde, patchAlEliminarRonda, primeraRonda } from '@/lib/draft/rounds-defaults'
import { hoyoDeSalidaEfectivo } from '@/golf/torneo/tarjeta-del-grupo'
import { limitesFechaTorneo } from '@/golf/tournament-fechas'
import { excedeRondasDeTorneo } from '@/golf/tournament-rounds'
import { opcionDeHoyosActual, opcionDeHoyosPorValor, opcionesDeHoyosDelTorneo } from '@/golf/torneo/opciones-de-hoyos'

import type { CourseOption } from '../types'
import { InlineFieldError, useFieldErrors } from '../components/InlineFieldError'
import { FechaEnPalabras } from '../components/FechaEnPalabras'

export type { CourseOption }

export interface RondasSectionProps {
  config: TournamentConfig
  applyChange: ApplyChangeManual
  courses: CourseOption[]
}

export function RondasSection({ config, applyChange, courses }: RondasSectionProps) {
  const rounds = config.rounds ?? []

  const courseMap = useMemo(() => {
    const m = new Map<string, CourseOption>()
    for (const c of courses) m.set(c.id, c)
    return m
  }, [courses])

  // Los inputs de fecha acotan lo mismo que valida el servidor. Se calcula una
  // vez por montaje: el margen es de días, no de segundos.
  const limitesFecha = useMemo(() => limitesFechaTorneo(new Date()), [])
  const fieldError = useFieldErrors()
  // «18 hoyos», «Hoyos 1-9» y, si el formato puede salir por el 10 (scramble, foursome), «Hoyos 10-18».
  const opcionesHoyos = useMemo(() => opcionesDeHoyosDelTorneo(config.format), [config.format])
  // La salida es del torneo y se elige en la ronda 1 (la de menor número, igual que al publicar). Las demás la heredan:
  // su «9» se rotula con esa salida, que es la que el motor les aplica.
  const primera = primeraRonda(rounds)
  const salidaDelTorneo = hoyoDeSalidaEfectivo(primera?.hoyo_inicio, primera?.hole_count ?? 18, config.format)
  const opcionesHoyosSiguientes = useMemo(
    () => opcionesDeHoyosDelTorneo(config.format, salidaDelTorneo),
    [config.format, salidaDelTorneo],
  )

  const updateAt = (idx: number, patch: Partial<RoundConfig>) => {
    const next = aplicarCambioDeRonda(rounds, idx, patch)
    // La fecha de la ronda 1 ES la fecha de inicio del torneo (un concepto, dos
    // inputs): se mueven juntas. `QueTorneoSection` hace lo mismo al revés.
    const esRonda1 = rounds[idx]?.round_number === 1
    if (esRonda1 && 'date' in patch) {
      applyChange({ rounds: next, date_start: patch.date ?? null })
    } else {
      applyChange({ rounds: next })
    }
  }

  const addRound = () => {
    applyChange({ rounds: [...rounds, nuevaRondaDesde(rounds)] })
  }

  const removeAt = (idx: number) => {
    // Renumera a 1..N (borrar la 2 de {1,2,3} deja {1,2}); cada ronda conserva
    // su cancha/fecha/hoyos. Si la que se va era la ronda 1, la nueva ronda 1
    // trae su propia fecha y la fecha de inicio la sigue (mismo concepto).
    // Renumera con lápida/_replace y mueve la fecha de inicio si se fue la ronda 1.
    applyChange(patchAlEliminarRonda(rounds, idx))
  }

  return (
    <section style={cardStyle}>
      <h2 style={titleStyle}>Rondas</h2>

      {rounds.length === 0 && (
        <p style={emptyStyle}>Agrega al menos una ronda para definir cancha, fecha y hoyos.</p>
      )}

      <div style={listStyle}>
        {rounds.map((round, idx) => {
          const selectedCourse = round.course_id ? courseMap.get(round.course_id) : null
          // Guardarrail de rating: el veredicto depende de los hoyos elegidos,
          // así que se relee en cada render del selector de hoyos. Una cancha
          // creada durante la sesión no está en `courses` (viene del SSR): ahí
          // no hay aviso y manda el gate del servidor.
          const veredictoCancha = selectedCourse?.aptitud?.[round.hole_count]
          const avisoBloqueante = veredictoCancha && !veredictoCancha.apta ? veredictoCancha.mensaje : null
          const avisoLeve = veredictoCancha?.apta ? veredictoCancha.advertencia : null
          return (
            <div key={`r-${round.round_number}-${idx}`} style={rowStyle}>
              <div style={rowHeaderStyle}>
                <span style={roundBadgeStyle}>Ronda {round.round_number}</span>
                <button
                  type="button"
                  style={removeBtnStyle}
                  onClick={() => removeAt(idx)}
                >
                  Eliminar
                </button>
              </div>

              <div style={rowGridStyle}>
                <div style={fieldStyle}>
                  <label style={labelStyle} htmlFor={`r-date-${idx}`}>Fecha</label>
                  <input
                    id={`r-date-${idx}`}
                    type="date"
                    style={{ ...inputStyle, ...fieldError(`rounds.${idx}.date`).borderStyle }}
                    {...fieldError(`rounds.${idx}.date`).inputProps}
                    value={round.date ?? ''}
                    min={limitesFecha.min}
                    max={limitesFecha.max}
                    onChange={(e) =>
                      updateAt(idx, { date: e.target.value || null })
                    }
                  />
                  <FechaEnPalabras fecha={round.date} />
                  <InlineFieldError state={fieldError(`rounds.${idx}.date`)} />
                </div>

                <div style={fieldStyle} id={`r-course-${idx}`}>
                  <label style={labelStyle}>Cancha</label>
                  <CourseSelector
                    conGenero={false}
                    initialValue={selectedCourse?.nombre ?? ''}
                    onSelect={(course) => {
                      updateAt(idx, { course_id: course.id })
                    }}
                  />
                </div>

                <div style={fieldStyle}>
                  <label style={labelStyle} htmlFor={`r-holes-${idx}`}>Hoyos</label>
                  <select
                    id={`r-holes-${idx}`}
                    style={inputStyle}
                    value={opcionDeHoyosActual(round.hole_count, round.hoyo_inicio, config.format, round === primera ? undefined : salidaDelTorneo).valor}
                    onChange={(e) => {
                      // Cantidad y salida viajan juntas: 18 hoyos o «Hoyos 1-9» dejan la salida en el 1.
                      if (round !== primera) {
                        // Las rondas siguientes no eligen salida: solo la cantidad de hoyos.
                        updateAt(idx, { hole_count: opcionDeHoyosPorValor(e.target.value, config.format, salidaDelTorneo).holeCount })
                        return
                      }
                      const elegida = opcionDeHoyosPorValor(e.target.value, config.format)
                      updateAt(idx, { hole_count: elegida.holeCount, hoyo_inicio: elegida.hoyoInicio })
                    }}
                  >
                    {(round === primera ? opcionesHoyos : opcionesHoyosSiguientes).map((o) => (
                      <option key={o.valor} value={o.valor}>{o.label}</option>
                    ))}
                  </select>
                </div>
              </div>

              {avisoBloqueante && (
                <div style={avisoCanchaStyle} role="alert">
                  <span style={avisoIconStyle} aria-hidden="true">!</span>
                  {/* El mensaje del dominio es el único texto: ya dice qué pasa
                      y qué hacer. Prefijarlo repetía la mitad de la frase. */}
                  <span>
                    <strong>{selectedCourse?.nombre}</strong> — {avisoBloqueante}
                  </span>
                </div>
              )}

              {avisoLeve && (
                <div style={avisoCanchaStyle}>
                  <span style={avisoIconStyle} aria-hidden="true">!</span>
                  <span>{avisoLeve}</span>
                </div>
              )}
            </div>
          )
        })}
      </div>

      {/* Tope de rondas (fuente única): con el tope alcanzado no se ofrece agregar otra. */}
      {!excedeRondasDeTorneo(rounds.length + 1) && (
        <button type="button" style={addBtnStyle} onClick={addRound}>
          + Agregar ronda
        </button>
      )}
    </section>
  )
}

const cardStyle: React.CSSProperties = {
  borderRadius: 14,
  border: '1px solid var(--border)',
  background: 'var(--card-bg)',
  padding: 20,
  fontFamily: '"DM Sans", sans-serif',
  display: 'flex',
  flexDirection: 'column',
  gap: 14,
}

const titleStyle: React.CSSProperties = {
  margin: 0,
  fontSize: 18,
  fontWeight: 600,
  color: 'var(--text-primary)',
}

const emptyStyle: React.CSSProperties = {
  margin: 0,
  fontSize: 13,
  fontStyle: 'italic',
  color: 'var(--text-secondary)',
}

const listStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 12,
}

const rowStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 10,
  padding: 12,
  borderRadius: 10,
  border: '1px solid var(--border)',
  background: 'var(--input-bg)',
}

const rowHeaderStyle: React.CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
}

const roundBadgeStyle: React.CSSProperties = {
  padding: '2px 10px',
  borderRadius: 999,
  background: 'var(--brand-gold)',
  color: '#070d18',
  fontSize: 12,
  fontWeight: 600,
}

const rowGridStyle: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
  gap: 10,
}

const fieldStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 4,
}

const labelStyle: React.CSSProperties = {
  fontSize: 12,
  fontWeight: 500,
  color: 'var(--text-secondary)',
}

const inputStyle: React.CSSProperties = {
  // ≥44px de alto: se elige en la cancha o con apuro, con el dedo (checklist de uso en cancha).
  minHeight: 44,
  boxSizing: 'border-box',
  padding: '8px 10px',
  borderRadius: 8,
  border: '1px solid var(--border)',
  background: 'var(--input-bg)',
  color: 'var(--text-primary)',
  fontFamily: '"DM Sans", sans-serif',
  fontSize: 13,
  outline: 'none',
}

const removeBtnStyle: React.CSSProperties = {
  padding: '6px 12px',
  borderRadius: 8,
  border: '1px solid var(--border)',
  background: 'transparent',
  color: 'var(--text-secondary)',
  fontFamily: '"DM Sans", sans-serif',
  fontSize: 12,
  cursor: 'pointer',
}

// Aviso de cancha no apta. Ámbar y no rojo: no es un error del organizador,
// es un dato que le falta al club. Mismo lenguaje visual que el panel de
// blockers del footer, que muestra este mismo motivo.
const avisoCanchaStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'flex-start',
  gap: 8,
  padding: '10px 12px',
  borderRadius: 8,
  background: 'rgba(217, 119, 6, 0.10)',
  border: '1px solid rgba(217, 119, 6, 0.35)',
  color: 'var(--text-primary)',
  fontSize: 12,
  lineHeight: 1.4,
}

const avisoIconStyle: React.CSSProperties = {
  flexShrink: 0,
  width: 16,
  height: 16,
  borderRadius: 999,
  background: '#d97706',
  color: '#fff',
  fontWeight: 700,
  fontSize: 11,
  lineHeight: '16px',
  textAlign: 'center',
}

const addBtnStyle: React.CSSProperties = {
  alignSelf: 'flex-start',
  padding: '8px 14px',
  borderRadius: 8,
  border: '1px dashed var(--brand-gold)',
  background: 'transparent',
  color: 'var(--brand-gold)',
  fontFamily: '"DM Sans", sans-serif',
  fontSize: 13,
  fontWeight: 500,
  cursor: 'pointer',
}
