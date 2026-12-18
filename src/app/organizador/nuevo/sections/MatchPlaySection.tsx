'use client'

// src/app/organizador/nuevo/sections/MatchPlaySection.tsx
//
// Sección "Match Play" — visible solo si format === 'match_play'.
// «¿Cómo se juega?»: por equipos (copa tipo Ryder) o una de las llaves. Por equipos = las dos categorías del
// torneo son los equipos (regla del motor: `esCopaPorEquipos`); acá se nombran como «Equipo 1» / «Equipo 2» y la
// sección Categorías se oculta. Las llaves editan config.match_play_config.

import { useEffect, useRef } from 'react'
import { LIST_ITEM_KEY, listPatchFrom } from '@/lib/draft/list-markers'
import type { TournamentConfig, MatchPlayConfig, CategoryConfig } from '@/lib/draft/types'
import { COPY_NOMBRES_DE_EQUIPO, categoriasDeUnaCopa, categoriasSinCopa, COPY_POR_EQUIPOS, esCopaPorEquipos, nombresDeEquiposValidos } from '@/golf/torneo/copa-por-equipos'
import type { ApplyChangeManual } from '../hooks/useDraftActions'
import { InlineFieldError, useFieldErrors } from '../components/InlineFieldError'
import { newCategory } from './CategoriasSection'
import { cardStyle, titleStyle, fieldStyle, labelStyle, inputStyle } from '../styles'
import { EQUIPO_DE_COPA } from '@/lib/torneo/colores-de-copa'
import { campoGrandeStyle, segmentadoStyle, segmentoStyle, tituloDeGrupoStyle } from '../pasos/estilos'

export interface MatchPlaySectionProps {
  config: TournamentConfig
  applyChange: ApplyChangeManual
  /**
   * `juegan` (paso 3, diseño v4): Individual / Dos equipos y, en la copa, el nombre de cada equipo con su color.
   * `llaves` («Más opciones»): sin copa, cómo se arman los matches y el desempate. Sin variante, todo junto.
   */
  variante?: 'juegan' | 'llaves'
}

const DEFAULT_MATCH_PLAY: MatchPlayConfig = {
  bracket_mode: 'single_elimination',
  extra_holes_on_tie: true,
}

/** Valor del selector para la copa: no es un `bracket_mode` (la copa la definen sus dos equipos). */
const POR_EQUIPOS = 'por_equipos'

export function MatchPlaySection({ config, applyChange, variante }: MatchPlaySectionProps) {
  // El default que la sección muestra se guarda al elegir Match Play: si no,
  // "Crear torneo" quedaba bloqueado por un bracket que se veía elegido.
  const faltaGuardar = config.format === 'match_play' && config.match_play_config == null
  useEffect(() => {
    if (faltaGuardar) applyChange({ match_play_config: DEFAULT_MATCH_PLAY })
  }, [faltaGuardar, applyChange])
  const fieldError = useFieldErrors()
  // «Dos equipos» deja el cursor en el nombre del primero (con el texto elegido: escribir lo reemplaza).
  const enfocarEquipo1 = useRef(false)
  const primerEquipo = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!enfocarEquipo1.current || !primerEquipo.current) return
    enfocarEquipo1.current = false
    primerEquipo.current.focus()
    primerEquipo.current.select()
  })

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

  if (variante === 'juegan') {
    const modoActual = mp.bracket_mode
    return (
      <div style={jueganStyle} role="group" aria-labelledby="t-juegan-titulo">
        <span id="t-juegan-titulo" style={tituloDeGrupoStyle}>Juegan</span>
        <div style={segmentadoStyle}>
          <button type="button" aria-pressed={!esCopa} style={segmentoStyle(!esCopa)} onClick={() => elegir(modoActual)}>
            Individual
          </button>
          <button
            type="button"
            aria-pressed={esCopa}
            style={segmentoStyle(esCopa)}
            onClick={() => { if (!esCopa) enfocarEquipo1.current = true; elegir(POR_EQUIPOS) }}
          >
            Dos equipos
          </button>
        </div>
        {esCopa && (
          <div style={equiposStyle}>
            {cats.map((cat, idx) => {
              const lado = EQUIPO_DE_COPA[idx === 0 ? 'A' : 'B']
              const error = fieldError(`categories.${idx}.name`)
              return (
                <div key={cat.id} style={fieldStyle}>
                  <div style={{ position: 'relative' }}>
                    <span aria-hidden="true" style={{ ...cuadradoStyle, background: lado.relleno }} />
                    <input
                      ref={idx === 0 ? primerEquipo : undefined}
                      id={`t-mp-equipo-${cat.id}`}
                      type="text"
                      aria-label={`Equipo ${idx + 1}`}
                      placeholder={`Equipo ${idx + 1}`}
                      autoComplete="off"
                      style={{ ...campoGrandeStyle, paddingLeft: 40, fontSize: 17, ...error.borderStyle }}
                      {...error.inputProps}
                      value={cat.name}
                      onChange={(e) => nombrar(idx, e.target.value)}
                    />
                  </div>
                  <InlineFieldError state={error} />
                </div>
              )
            })}
            {!nombresDeEquiposValidos(cats) && (
              <p role="alert" style={{ gridColumn: '1 / -1', margin: 0, fontSize: 13, color: 'var(--error-fg)' }}>
                {COPY_NOMBRES_DE_EQUIPO}
              </p>
            )}
          </div>
        )}
      </div>
    )
  }

  // En «Más opciones», la copa no tiene nada más que elegir (sus equipos están arriba, en «Juegan»).
  if (variante === 'llaves' && esCopa) return null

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
          {variante !== 'llaves' && <option value={POR_EQUIPOS}>{COPY_POR_EQUIPOS}</option>}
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

const jueganStyle: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 10 }

const cuadradoStyle: React.CSSProperties = {
  position: 'absolute',
  left: 16,
  top: '50%',
  width: 14,
  height: 14,
  marginTop: -7,
  borderRadius: 3,
}

const toggleLabelStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  fontSize: 14,
  color: 'var(--text-primary)',
  cursor: 'pointer',
}
