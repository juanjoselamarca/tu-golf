'use client'

// src/app/organizador/nuevo/sections/MatchPlaySection.tsx
//
// Sección "Match Play" — visible solo si format === 'match_play'.
// «¿Cómo se juega?» (paso 3): Dos equipos (copa tipo Ryder) o Uno contra uno. Dos equipos = las dos categorías del
// torneo son los equipos (regla del motor: `esCopaPorEquipos`); acá se nombran como «Equipo 1» / «Equipo 2» y la
// sección Categorías se oculta. Las llaves (eliminación, todos contra todos) no se ofrecen: el torneo no guarda
// `bracket_mode` y el en vivo las pinta como matches sueltos (ver `componenteDelLeaderboard`). En «Más opciones»
// queda el desempate de los matches sueltos.

import { useEffect, useRef } from 'react'
import { LIST_ITEM_KEY, listPatchFrom } from '@/lib/draft/list-markers'
import type { TournamentConfig, MatchPlayConfig, CategoryConfig } from '@/lib/draft/types'
import { COPY_NOMBRES_DE_EQUIPO, categoriasDeUnaCopa, categoriasSinCopa, esCopaPorEquipos, nombresDeEquiposValidos } from '@/golf/torneo/copa-por-equipos'
import type { ApplyChangeManual } from '../hooks/useDraftActions'
import { InlineFieldError, useFieldErrors } from '../components/InlineFieldError'
import { newCategory } from './CategoriasSection'
import { cardStyle, titleStyle, fieldStyle } from '../styles'
import { EQUIPO_DE_COPA } from '@/lib/torneo/colores-de-copa'
import { MODO_DE_MATCH_PLAY_POR_DEFECTO } from '@/lib/draft/modos-de-match-play'
import { campoGrandeStyle } from '../pasos/estilos'
import { ListaDeVariantes, PreguntaConEjemplo } from '../pasos/VariantesDelFormato'
import { MODO_DE_LA_VARIANTE, VARIANTES_MATCH_PLAY, varianteMatchPlay, type VarianteMatchPlay } from '../pasos/variantes'
import { FONT_SIZE } from '@/lib/font-size'

export interface MatchPlaySectionProps {
  config: TournamentConfig
  applyChange: ApplyChangeManual
  /**
   * `juegan` (paso 3, diseño v4): «¿Cómo se juega?» Dos equipos / Uno contra uno y, en la copa, el nombre de cada
   * equipo con su color. `llaves` («Más opciones»), o sin variante: el desempate de los matches sueltos.
   */
  variante?: 'juegan' | 'llaves'
  /** «Ver ejemplo» junto a «¿Cómo se juega?» (solo en `juegan`). */
  onVerEjemplo?: () => void
}

const DEFAULT_MATCH_PLAY: MatchPlayConfig = {
  bracket_mode: MODO_DE_MATCH_PLAY_POR_DEFECTO,
  extra_holes_on_tie: true,
}

export function MatchPlaySection({ config, applyChange, variante, onVerEjemplo }: MatchPlaySectionProps) {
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
  const elegir = (valor: VarianteMatchPlay) => {
    if (valor === 'dos_equipos') {
      if (!esCopa) { enfocarEquipo1.current = true; dejarCategorias(categoriasDeUnaCopa(cats, newCategory)) }
      return
    }
    // Lo que escribía la opción del selector de antes («1 vs 1», «Eliminación simple»…): un solo cambio, el modo y,
    // si venía de una copa, sus categorías reducidas a una (con dos el motor la seguiría tratando como copa).
    applyChange({
      match_play_config: { ...mp, bracket_mode: MODO_DE_LA_VARIANTE[valor] },
      ...(esCopa ? { categories: listPatchFrom(cats, categoriasSinCopa(cats), LIST_ITEM_KEY.categories) } : {}),
    })
  }
  const nombrar = (idx: number, name: string) => {
    applyChange({ categories: cats.map((c, i) => (i === idx ? { ...c, name } : c)) })
  }

  if (variante === 'juegan') {
    return (
      <div style={jueganStyle}>
        <PreguntaConEjemplo id="t-mp-como-titulo" texto="¿Cómo se juega?" onVerEjemplo={onVerEjemplo} />
        <ListaDeVariantes
          tituloId="t-mp-como-titulo"
          prefijo="t-mp-como"
          opciones={VARIANTES_MATCH_PLAY}
          elegida={varianteMatchPlay(config)}
          onElegir={elegir}
        />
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
                      style={{ ...campoGrandeStyle, paddingLeft: 40, fontSize: FONT_SIZE.h2, ...error.borderStyle }}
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
              <p role="alert" style={{ gridColumn: '1 / -1', margin: 0, fontSize: FONT_SIZE.caption, color: 'var(--error-fg)' }}>
                {COPY_NOMBRES_DE_EQUIPO}
              </p>
            )}
          </div>
        )}
      </div>
    )
  }

  // La copa no tiene nada más que elegir (sus equipos están en el paso, en «¿Cómo se juega?»).
  if (esCopa) return null

  return (
    <section style={cardStyle}>
      <h2 style={titleStyle}>Match Play</h2>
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
    </section>
  )
}

const equiposStyle: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
  gap: 12,
}

const jueganStyle: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 8 }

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
  fontSize: FONT_SIZE.small,
  color: 'var(--text-primary)',
  cursor: 'pointer',
}
