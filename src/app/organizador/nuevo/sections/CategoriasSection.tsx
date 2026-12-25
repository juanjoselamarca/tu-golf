'use client'

// src/app/organizador/nuevo/sections/CategoriasSection.tsx
//
// Sección "Categorías": lista editable inline.
// Edita config.categories.

import { LIST_ITEM_KEY, listPatchFrom } from '@/lib/draft/list-markers'
import type { ApplyChangeManual } from '../hooks/useDraftActions'
import type { TournamentConfig, CategoryConfig } from '@/lib/draft/types'
import { useCourseTeeNames } from '../hooks/useCourseTeeNames'
import { CategoryTeeSelect } from '../components/CategoryTeeSelect'
import { InlineFieldError, useFieldErrors } from '../components/InlineFieldError'
import { agregarCategoriaLoHariaCopa, COPY_POR_EQUIPOS, esCopaPorEquipos } from '@/golf/torneo/copa-por-equipos'
import {
  addBtnStyle,
  cardStyle,
  emptyStyle,
  fieldStyle,
  inputStyle,
  labelStyle,
  listStyle,
  removeBtnStyle,
  rowGridStyle,
  rowStyle,
  titleStyle,
} from '../styles'
import { FONT_SIZE } from '@/lib/font-size'

export interface CategoriasSectionProps {
  config: TournamentConfig
  applyChange: ApplyChangeManual
}

/** Una categoría nueva del borrador (también la de un equipo de la copa: `MatchPlaySection`). */
/** El nombre con que nace una categoría agregada («+ Agregar categoría», «Juegan: Por categorías»). */
export const NOMBRE_DE_CATEGORIA_NUEVA = 'Nueva categoría'

/**
 * Si la categoría tiene algo que el organizador escribió (nombre propio, rango de hándicap, género, edad o salida):
 * borrarla pierde ese trabajo. Recién agregada y sin tocar, no.
 */
export function categoriaConDatos(c: CategoryConfig): boolean {
  const nombre = c.name?.trim() ?? ''
  return (nombre !== '' && nombre !== NOMBRE_DE_CATEGORIA_NUEVA)
    || c.handicap_min != null || c.handicap_max != null || c.gender != null
    || c.age_min != null || c.age_max != null || !!c.default_tee_color
}

export function newCategory(name = NOMBRE_DE_CATEGORIA_NUEVA): CategoryConfig {
  return {
    id:
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `cat-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name,
    handicap_min: null,
    handicap_max: null,
    gender: null,
    default_tee_color: '',
  }
}

export function CategoriasSection({ config, applyChange }: CategoriasSectionProps) {
  const cats = config.categories ?? []
  // Copa por equipos: sus dos categorías SON los equipos y se editan como «Equipos» en la sección Match Play.
  const esCopa = esCopaPorEquipos(config.format, cats)
  const teeNames = useCourseTeeNames((config.rounds ?? []).map((r) => r.course_id))

  const fieldError = useFieldErrors()
  const updateAt = (idx: number, patch: Partial<CategoryConfig>) => {
    const next = cats.map((c, i) => (i === idx ? { ...c, ...patch } : c))
    applyChange({ categories: next })
  }

  const removeAt = (idx: number) => {
    // Lápida: mandar la lista sin el item no borra (el merge es por id).
    applyChange({ categories: listPatchFrom(cats, cats.filter((_, i) => i !== idx), LIST_ITEM_KEY.categories) })
  }

  const addCategory = () => {
    applyChange({ categories: [...cats, newCategory()] })
  }

  if (esCopa) return null

  return (
    <section style={cardStyle}>
      <h2 style={titleStyle}>Categorías</h2>

      {cats.length === 0 && (
        <p style={emptyStyle}>
          Sin categorías. Agrega al menos una (ej. Damas, Caballeros, Senior).
        </p>
      )}

      <div style={listStyle}>
        {cats.map((cat, idx) => {
          const rangoAlReves =
            cat.handicap_min != null &&
            cat.handicap_max != null &&
            cat.handicap_min >= cat.handicap_max

          return (
          <div key={cat.id} style={rowStyle}>
            <div style={rowGridStyle}>
              <div style={fieldStyle}>
                <label style={labelStyle} htmlFor={`cat-name-${cat.id}`}>Nombre</label>
                <input
                  id={`cat-name-${cat.id}`}
                  type="text"
                  style={{ ...inputStyle, ...fieldError(`categories.${idx}.name`).borderStyle }}
                  {...fieldError(`categories.${idx}.name`).inputProps}
                  value={cat.name}
                  onChange={(e) => updateAt(idx, { name: e.target.value })}
                />
                <InlineFieldError state={fieldError(`categories.${idx}.name`)} />
              </div>

              <div style={fieldStyle}>
                <label style={labelStyle} htmlFor={`cat-hmin-${cat.id}`}>HCP min</label>
                <input
                  id={`cat-hmin-${cat.id}`}
                  type="number"
                  step="0.1"
                  style={{
                    ...inputStyle,
                    ...fieldError(`categories.${idx}.handicap_min`).borderStyle,
                  }}
                  {...fieldError(`categories.${idx}.handicap_min`).inputProps}
                  // Rango al revés: aria-invalid lo pinta rojo (DraftEditorStyles) y lo anuncia.
                  {...(rangoAlReves ? { 'aria-invalid': true } : {})}
                  value={cat.handicap_min ?? ''}
                  onChange={(e) =>
                    updateAt(idx, {
                      handicap_min: e.target.value === '' ? null : Number(e.target.value),
                    })
                  }
                />
                <InlineFieldError state={fieldError(`categories.${idx}.handicap_min`)} />
              </div>

              <div style={fieldStyle}>
                <label style={labelStyle} htmlFor={`cat-hmax-${cat.id}`}>HCP max</label>
                <input
                  id={`cat-hmax-${cat.id}`}
                  type="number"
                  step="0.1"
                  style={{
                    ...inputStyle,
                    ...fieldError(`categories.${idx}.handicap_max`).borderStyle,
                  }}
                  {...fieldError(`categories.${idx}.handicap_max`).inputProps}
                  // Rango al revés: aria-invalid lo pinta rojo (DraftEditorStyles) y lo anuncia.
                  {...(rangoAlReves ? { 'aria-invalid': true } : {})}
                  value={cat.handicap_max ?? ''}
                  onChange={(e) =>
                    updateAt(idx, {
                      handicap_max: e.target.value === '' ? null : Number(e.target.value),
                    })
                  }
                />
                <InlineFieldError state={fieldError(`categories.${idx}.handicap_max`)} />
                {rangoAlReves && (
                  <span style={{ fontSize: FONT_SIZE.caption, color: 'var(--error-fg)', marginTop: 2 }}>
                    El mínimo debe ser menor al máximo
                  </span>
                )}
              </div>

              <div style={fieldStyle}>
                <label style={labelStyle} htmlFor={`cat-gender-${cat.id}`}>Género</label>
                <select
                  id={`cat-gender-${cat.id}`}
                  style={inputStyle}
                  value={cat.gender ?? ''}
                  onChange={(e) =>
                    updateAt(idx, {
                      gender: (e.target.value || null) as CategoryConfig['gender'],
                    })
                  }
                >
                  <option value="">Sin definir</option>
                  <option value="male">Caballeros</option>
                  <option value="female">Damas</option>
                  <option value="mixed">Mixto</option>
                </select>
              </div>

              <div style={fieldStyle}>
                <label style={labelStyle} htmlFor={`cat-tee-${cat.id}`}>Tee por defecto</label>
                <CategoryTeeSelect
                  id={`cat-tee-${cat.id}`}
                  value={cat.default_tee_color ?? ''}
                  gender={cat.gender}
                  teeNames={teeNames}
                  selectStyle={inputStyle}
                  onChange={(value) => updateAt(idx, { default_tee_color: value })}
                />
              </div>
            </div>

            <button
              type="button"
              style={removeBtnStyle}
              onClick={() => removeAt(idx)}
              aria-label={`Eliminar categoría ${cat.name}`}
            >
              Eliminar
            </button>
          </div>
        )})}
      </div>

      {/* Match play con dos categorías ES una copa (regla del motor): eso se elige arriba, no agregando una categoría. */}
      {agregarCategoriaLoHariaCopa(config.format, cats) ? (
        <p style={emptyStyle}>Para jugar con dos equipos, elige «{COPY_POR_EQUIPOS}» en «¿Cómo se juega?».</p>
      ) : (
        <button type="button" style={addBtnStyle} onClick={addCategory}>
          + Agregar categoría
        </button>
      )}
    </section>
  )
}

