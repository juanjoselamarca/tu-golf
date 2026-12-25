'use client'

// src/app/organizador/nuevo/pasos/PasoBasico.tsx
//
// Paso 1 de 3, «Lo básico» (diseño v4, pantalla 1): nombre, fecha y primera salida.
// - La fecha de inicio ES la fecha de la ronda 1: al cambiarla se mueve `rounds[0].date` (el validador rechaza que
//   queden distintas). Los límites del input salen de la misma regla que valida el servidor.
// - Primera salida: la hora del primer grupo (`first_tee_time`). Sin elegir, muestra la que la app usa
//   (`HORA_DE_INICIO_POR_DEFECTO`) con la píldora «sugerido»; los grupos se arman desde ella.
// «Editar torneo» usa este mismo paso: con el torneo empezado la primera salida va fija (`primeraSalidaFija`), y en un
// torneo de varias rondas la fecha lleva su nota (`notaDeLaFecha`).

import { useMemo, type ReactNode } from 'react'
import type { TournamentConfig } from '@/lib/draft/types'
import { limitesFechaTorneo } from '@/golf/tournament-fechas'
import { HORA_DE_INICIO_POR_DEFECTO, primeraSalidaElegida } from '@/golf/torneo/salidas'
import { PildoraSugerido } from '@/components/PildoraSugerido'
import { InlineFieldError, useFieldErrors } from '../components/InlineFieldError'
import { FechaEnPalabras } from '../components/FechaEnPalabras'
import { campoGrandeStyle, etiquetaPasoStyle, filaEtiquetaStyle, grupoPasoStyle } from './estilos'
import { FONT_SIZE } from '@/lib/font-size'

export function PasoBasico({ config, applyChange, notaDeLaFecha, primeraSalidaFija }: {
  config: TournamentConfig
  applyChange: (partial: Partial<TournamentConfig>) => void
  /** Bajo la fecha (al editar un torneo de varias rondas: las otras no se mueven). */
  notaDeLaFecha?: string | null
  /** Al editar un torneo empezado: la primera salida fija, con su motivo, en lugar del campo. */
  primeraSalidaFija?: ReactNode
}) {
  const limitesFecha = useMemo(() => limitesFechaTorneo(new Date()), [])
  const fieldError = useFieldErrors()
  const nameError = fieldError('name')
  const dateError = fieldError('date_start')
  const salidaElegida = primeraSalidaElegida(config.first_tee_time)

  return (
    <div style={grupoPasoStyle}>
      <div style={campoStyle}>
        <label style={etiquetaPasoStyle} htmlFor="t-name">Nombre del torneo</label>
        <input
          id="t-name"
          type="text"
          value={config.name}
          placeholder="Ej.: Copa del Club"
          autoComplete="off"
          style={{ ...campoGrandeStyle, ...nameError.borderStyle }}
          {...nameError.inputProps}
          onChange={(e) => applyChange({ name: e.target.value })}
        />
        <InlineFieldError state={nameError} />
      </div>

      <div style={campoStyle}>
        <label style={etiquetaPasoStyle} htmlFor="t-date">Fecha</label>
        <input
          id="t-date"
          type="date"
          value={config.date_start ?? ''}
          style={{ ...campoGrandeStyle, ...dateError.borderStyle }}
          {...dateError.inputProps}
          min={limitesFecha.min}
          max={limitesFecha.max}
          onChange={(e) => {
            const nextDate = e.target.value || null
            const nextRounds = config.rounds.map((r) => (r.round_number === 1 ? { ...r, date: nextDate } : r))
            applyChange({ date_start: nextDate, rounds: nextRounds })
          }}
        />
        <FechaEnPalabras fecha={config.date_start} />
        <InlineFieldError state={dateError} />
        {notaDeLaFecha && <p style={notaStyle}>{notaDeLaFecha}</p>}
      </div>

      {primeraSalidaFija ?? <div style={campoStyle}>
        <div style={filaEtiquetaStyle}>
          <label style={etiquetaPasoStyle} htmlFor="t-primera-salida">Primera salida</label>
          {!salidaElegida && <PildoraSugerido />}
        </div>
        <input
          id="t-primera-salida"
          type="time"
          step={60}
          value={salidaElegida ?? HORA_DE_INICIO_POR_DEFECTO}
          style={campoGrandeStyle}
          onChange={(e) => applyChange({ first_tee_time: primeraSalidaElegida(e.target.value) })}
        />
      </div>}
    </div>
  )
}

const campoStyle: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 8 }

const notaStyle: React.CSSProperties = { margin: 0, fontSize: FONT_SIZE.body, lineHeight: 1.4, color: 'var(--text-2)' }
