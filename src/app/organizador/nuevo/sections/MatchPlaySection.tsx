'use client'

// src/app/organizador/nuevo/sections/MatchPlaySection.tsx
//
// Sección "Match Play" — visible solo si format === 'match_play'.
// «¿Cómo se juega?»: por equipos (copa tipo Ryder) o una de las llaves. Por equipos = las dos categorías del
// torneo son los equipos (regla del motor: `esCopaPorEquipos`); acá se nombran como «Equipo 1» / «Equipo 2» y la
// sección Categorías se oculta. Las llaves editan config.match_play_config.

import { useEffect } from 'react'
import { LIST_ITEM_KEY, listPatchFrom } from '@/lib/draft/list-markers'
import type { TournamentConfig, MatchPlayConfig, CategoryConfig } from '@/lib/draft/types'
import { COPY_NOMBRES_DE_EQUIPO, categoriasDeUnaCopa, categoriasSinCopa, COPY_POR_EQUIPOS, esCopaPorEquipos, nombresDeEquiposValidos } from '@/golf/torneo/copa-por-equipos'
import type { ApplyChangeManual } from '../hooks/useDraftActions'
import { InlineFieldError, useFieldErrors } from '../components/InlineFieldError'
import { newCategory } from './CategoriasSection'
import { cardStyle, titleStyle, fieldStyle, labelStyle, inputStyle } from '../styles'

export interface MatchPlaySectionProps {
  config: TournamentConfig
  applyChange: ApplyChangeManual
}

const DEFAULT_MATCH_PLAY: MatchPlayConfig = {
  bracket_mode: 'single_elimination',
  extra_holes_on_tie: true,
}

/** Valor del selector para la copa: no es un `bracket_mode` (la copa la definen sus dos equipos). */
const POR_EQUIPOS = 'por_equipos'

export function MatchPlaySection({ config, applyChange }: MatchPlaySectionProps) {
  // El default que la sección muestra se guarda al elegir Match Play: si no,
  // "Crear torneo" quedaba bloqueado por un bracket que se veía elegido.
  const faltaGuardar = config.format === 'match_play' && config.match_play_config == null
  useEffect(() => {
    if (faltaGuardar) applyChange({ match_play_config: DEFAULT_MATCH_PLAY })
  }, [faltaGuardar, applyChange])
  const fieldError = useFieldErrors()

  if (config.format !== 'match_play') return null

  const mp: MatchPlayConfig = config.match_play_config ?? DEFAULT_MATCH_PLAY
  const cats: CategoryConfig[] = config.categories ?? []
  const esCopa = esCopaPorEquipos(config.format, cats)

  const update = (patch: Partial<MatchPlayConfig>) => {
    applyChange({ match_play_config: { ...mp, ...patch } })
  }
  const dejarCategorias = (next: CategoryConfig[]) => {
    applyChange({ categories: listPatchFrom(cats, next, LIST_ITEM_KEY.categories) })
  }
  const elegir = (valor: string) => {
    if (valor === POR_EQUIPOS) { if (!esCopa) dejarCategorias(categoriasDeUnaCopa(cats, newCategory)); return }
    // Un solo cambio: la llave elegida y, si venía de una copa, sus categorías reducidas a una.
    applyChange({
      match_play_config: { ...mp, bracket_mode: valor as MatchPlayConfig['bracket_mode'] },
      ...(esCopa ? { categories: listPatchFrom(cats, categoriasSinCopa(cats), LIST_ITEM_KEY.categories) } : {}),
    })
  }
  const nombrar = (idx: number, name: string) => {
    applyChange({ categories: cats.map((c, i) => (i === idx ? { ...c, name } : c)) })
  }

  return (
    <section style={cardStyle}>
      <h2 style={titleStyle}>Match Play</h2>

      <div style={fieldStyle}>
        <label style={labelStyle} htmlFor="t-mp-bracket">¿Cómo se juega?</label>
        <select
          id="t-mp-bracket"
          style={inputStyle}
          value={esCopa ? POR_EQUIPOS : mp.bracket_mode}
          onChange={(e) => elegir(e.target.value)}
        >
          <option value={POR_EQUIPOS}>{COPY_POR_EQUIPOS}</option>
          <option value="single_elimination">Eliminación simple</option>
          <option value="round_robin">Round robin (todos contra todos)</option>
          <option value="one_vs_one">1 vs 1 (duelo único)</option>
        </select>
      </div>

      {esCopa ? (
        <div style={equiposStyle}>
          {cats.map((cat, idx) => (
            <div key={cat.id} style={fieldStyle}>
              <label style={labelStyle} htmlFor={`t-mp-equipo-${cat.id}`}>Equipo {idx + 1}</label>
              <input
                id={`t-mp-equipo-${cat.id}`}
                type="text"
                style={{ ...inputStyle, ...fieldError(`categories.${idx}.name`).borderStyle }}
                {...fieldError(`categories.${idx}.name`).inputProps}
                value={cat.name}
                onChange={(e) => nombrar(idx, e.target.value)}
              />
              <InlineFieldError state={fieldError(`categories.${idx}.name`)} />
            </div>
          ))}
          {!nombresDeEquiposValidos(cats) && (
            <p role="alert" style={{ gridColumn: '1 / -1', margin: 0, fontSize: 13, color: 'var(--error-fg)' }}>
              {COPY_NOMBRES_DE_EQUIPO}
            </p>
          )}
        </div>
      ) : (
        <div style={fieldStyle}>
          <label style={toggleLabelStyle}>
            <input
              type="checkbox"
              checked={mp.extra_holes_on_tie}
              onChange={(e) => update({ extra_holes_on_tie: e.target.checked })}
            />
            <span>Hoyos de desempate si quedan iguales</span>
          </label>
        </div>
      )}
    </section>
  )
}

const equiposStyle: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
  gap: 12,
}

const toggleLabelStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  fontSize: 14,
  color: 'var(--text-primary)',
  cursor: 'pointer',
}
