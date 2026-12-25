'use client'

// src/app/organizador/nuevo/pasos/VariantesDelFormato.tsx
//
// Las piezas de las variantes del paso 3 (diseño v4, mockup ver-ejemplo): la pregunta con «Ver ejemplo» a la derecha,
// la lista de opción única de las variantes y, en Stroke Play y Stableford, «Puntos por hoyo» y «Juegan». Match Play
// usa la misma pregunta y lista desde `MatchPlaySection` (variante `juegan`). Qué escribe cada opción: `variantes.ts`.

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Eye } from '@/components/icons'
import { LIST_ITEM_KEY, listPatchFrom } from '@/lib/draft/list-markers'
import type { TournamentConfig } from '@/lib/draft/types'
import { TABLA_STABLEFORD_OFICIAL } from '@/golf/core/stableford-score'
import type { ApplyChangeManual } from '../hooks/useDraftActions'
import { categoriaConDatos, newCategory } from '../sections/CategoriasSection'
import { StablefordSection } from '../sections/StablefordSection'
import { segmentadoStyle, segmentoStyle, tituloDeGrupoStyle } from './estilos'
import { formatoConJuegan, juegan, PUNTOS_STABLEFORD_VISIBLES, VARIANTES_STABLEFORD, type OpcionDeVariante, type PuntosStableford } from './variantes'
import { FONT_SIZE } from '@/lib/font-size'

/** El botón «Ver ejemplo»: el ojo y el texto, a la derecha de la pregunta (44 px de alto). */
export function BotonVerEjemplo({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} style={verEjemploStyle}>
      <Eye aria-hidden="true" width={18} height={18} strokeWidth={2} />
      Ver ejemplo
    </button>
  )
}

/** La pregunta del grupo y, si va, «Ver ejemplo» a su derecha. */
export function PreguntaConEjemplo({ id, texto, onVerEjemplo }: { id: string; texto: string; onVerEjemplo?: () => void }) {
  return (
    <div style={preguntaStyle}>
      <span id={id} style={tituloDeGrupoStyle}>{texto}</span>
      {onVerEjemplo && <BotonVerEjemplo onClick={onVerEjemplo} />}
    </div>
  )
}

/** Lista de opción única de las variantes: fila de 60 px, radio de 22 px, nombre y una línea. */
export function ListaDeVariantes<V extends string>({ tituloId, opciones, elegida, onElegir, prefijo }: {
  tituloId: string
  opciones: readonly OpcionDeVariante<V>[]
  elegida: V
  onElegir: (v: V) => void
  prefijo: string
}) {
  return (
    <div role="radiogroup" aria-labelledby={tituloId} style={listaStyle}>
      {opciones.map((o) => {
        const on = o.value === elegida
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={o.label}
            aria-describedby={`${prefijo}-${o.value}`}
            onClick={() => onElegir(o.value)}
            style={filaStyle}
          >
            <span aria-hidden="true" style={radioStyle(on)} />
            <span style={{ display: 'flex', flexDirection: 'column', gap: 1, minWidth: 0 }}>
              <span style={{ fontSize: FONT_SIZE.body, fontWeight: on ? 600 : 500, color: 'var(--text)' }}>{o.label}</span>
              <span id={`${prefijo}-${o.value}`} style={{ fontSize: FONT_SIZE.small, color: 'var(--text-2)' }}>{o.descripcion}</span>
            </span>
          </button>
        )
      })}
    </div>
  )
}

export interface PuntosPorHoyoProps {
  config: TournamentConfig
  applyChange: ApplyChangeManual
  /** «Propios» elegido (estado de la vista: con la tabla aún oficial, no hay nada que guardar). */
  puntosPropios: boolean
  onPuntosPropios: (propios: boolean) => void
  onVerEjemplo?: () => void
}

/** «Puntos por hoyo: Oficiales / Propios» de un Stableford, con la tabla bajo «Propios». Lo usan crear y editar. */
export function PuntosPorHoyo({ config, applyChange, puntosPropios, onPuntosPropios, onVerEjemplo }: PuntosPorHoyoProps) {
  const elegirPuntos = (v: PuntosStableford) => {
    onPuntosPropios(v === 'propios')
    // Oficiales vuelve a la tabla R&A (la que el motor aplica). Propios no escribe nada hasta que se edita la tabla.
    if (v === 'oficiales') applyChange({ stableford_config: { points_table: { ...TABLA_STABLEFORD_OFICIAL } } })
  }
  return (
    <div style={grupoStyle} id="t-puntos">
      <PreguntaConEjemplo id="t-puntos-titulo" texto="Puntos por hoyo" onVerEjemplo={onVerEjemplo} />
      <ListaDeVariantes
        tituloId="t-puntos-titulo"
        prefijo="t-puntos"
        opciones={VARIANTES_STABLEFORD}
        elegida={puntosPropios ? 'propios' : 'oficiales'}
        onElegir={elegirPuntos}
      />
      {puntosPropios && <StablefordSection config={config} applyChange={applyChange} />}
    </div>
  )
}

export interface VariantesIndividualesProps {
  config: TournamentConfig
  applyChange: ApplyChangeManual
  /** «Puntos por hoyo: Propios» elegido (estado de la vista: con la tabla aún oficial, no hay nada que guardar). */
  puntosPropios: boolean
  onPuntosPropios: (propios: boolean) => void
  onVerEjemplo: () => void
  /** «Por categorías»: las categorías se nombran en «Más opciones → Categorías». */
  onVerCategorias: () => void
}

/** Stroke Play y Stableford: «Puntos por hoyo» (solo Stableford) y «Juegan». Otro formato: nada. */
export function VariantesIndividuales({ config, applyChange, puntosPropios, onPuntosPropios, onVerEjemplo, onVerCategorias }: VariantesIndividualesProps) {
  // «Individual» con categorías ya nombradas o con rango: se pregunta antes de borrarlas (un toque no pierde trabajo).
  const [confirmarIndividual, setConfirmarIndividual] = useState(false)
  const cancelarRef = useRef<HTMLButtonElement>(null)
  const individualRef = useRef<HTMLButtonElement>(null)
  // Al abrir la pregunta el foco va a «Cancelar» (lo que no destruye); al cerrarla sin borrar, vuelve a «Individual».
  useEffect(() => { if (confirmarIndividual) cancelarRef.current?.focus() }, [confirmarIndividual])
  const cancelar = () => { setConfirmarIndividual(false); individualRef.current?.focus() }
  if (!formatoConJuegan(config.format)) return null
  const stableford = config.format === 'stableford'
  const conPuntos = stableford && PUNTOS_STABLEFORD_VISIBLES
  const cats = config.categories ?? []
  const actual = juegan(cats)

  const elegirJuegan = (v: 'individual' | 'por_categorias') => {
    if (v === actual) { if (v === 'por_categorias') onVerCategorias(); return }
    if (v === 'por_categorias') {
      // Lo mismo que «+ Agregar categoría» en «Más opciones → Categorías», hasta que haya dos; ahí se nombran.
      const nuevas = cats.length === 0 ? [newCategory(), newCategory()] : [newCategory()]
      applyChange({ categories: [...cats, ...nuevas] })
      onVerCategorias()
      return
    }
    if (cats.slice(1).some(categoriaConDatos)) { setConfirmarIndividual(true); return }
    pasarAIndividual()
  }
  // Lo mismo que «Eliminar» en cada categoría menos la primera: queda una y todos compiten juntos.
  const pasarAIndividual = () => {
    setConfirmarIndividual(false)
    // «Borrar» desaparece con la pregunta: el foco vuelve a «Individual», no se pierde en el body.
    individualRef.current?.focus()
    applyChange({ categories: listPatchFrom(cats, cats.slice(0, 1), LIST_ITEM_KEY.categories) })
  }
  const aBorrar = cats.slice(1)

  return (
    <>
      {conPuntos && (
        <PuntosPorHoyo config={config} applyChange={applyChange} puntosPropios={puntosPropios}
          onPuntosPropios={onPuntosPropios} onVerEjemplo={onVerEjemplo} />
      )}
      <div style={grupoStyle} role="group" aria-labelledby="t-juegan-titulo">
        <PreguntaConEjemplo id="t-juegan-titulo" texto="Juegan" onVerEjemplo={conPuntos ? undefined : onVerEjemplo} />
        <div style={segmentadoStyle}>
          <button ref={individualRef} type="button" aria-pressed={actual === 'individual'} style={segmentoStyle(actual === 'individual')} onClick={() => elegirJuegan('individual')}>
            Individual
          </button>
          <button type="button" aria-pressed={actual === 'por_categorias'} style={segmentoStyle(actual === 'por_categorias')} onClick={() => elegirJuegan('por_categorias')}>
            Por categorías
          </button>
        </div>
        {confirmarIndividual && actual === 'por_categorias' && (
          <div role="alertdialog" aria-labelledby="t-juegan-confirmar" style={confirmarStyle} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); cancelar() } }}>
            <p id="t-juegan-confirmar" style={{ margin: 0, fontSize: FONT_SIZE.body, color: 'var(--text)' }}>
              {aBorrar.length === 1
                ? <>Se borra la categoría «{aBorrar[0].name.trim() || 'sin nombre'}». Todos juegan juntos en «{cats[0]?.name.trim() || 'General'}».</>
                : <>Se borran {aBorrar.length} categorías. Todos juegan juntos en «{cats[0]?.name.trim() || 'General'}».</>}
            </p>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" onClick={pasarAIndividual} style={botonConfirmarStyle(true)}>Borrar</button>
              <button ref={cancelarRef} type="button" onClick={cancelar} style={botonConfirmarStyle(false)}>Cancelar</button>
            </div>
          </div>
        )}
        {actual === 'por_categorias' && !confirmarIndividual && (
          <button type="button" onClick={onVerCategorias} style={enlaceStyle}>
            {cats.length === 1 ? '1 categoría' : `${cats.length} categorías`} · Editar
          </button>
        )}
      </div>
    </>
  )
}

export function GrupoDeVariantes({ children }: { children: ReactNode }) {
  return <div style={grupoStyle}>{children}</div>
}

const grupoStyle: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 8 }

const preguntaStyle: React.CSSProperties = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 44 }

const verEjemploStyle: React.CSSProperties = {
  appearance: 'none',
  flex: 'none',
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  height: 44,
  padding: '0 14px',
  borderRadius: 22,
  border: '1px solid var(--campo, var(--border-md))',
  background: 'var(--input-bg, var(--bg-surface))',
  boxShadow: '0 1px 2px rgba(26,29,36,.06)',
  color: 'var(--brand-on-bg)',
  fontFamily: 'inherit',
  fontSize: FONT_SIZE.small,
  fontWeight: 600,
  cursor: 'pointer',
}

const listaStyle: React.CSSProperties = { display: 'flex', flexDirection: 'column' }

const filaStyle: React.CSSProperties = {
  appearance: 'none',
  display: 'grid',
  gridTemplateColumns: '22px 1fr',
  columnGap: 12,
  alignItems: 'center',
  minHeight: 60,
  padding: '8px 0',
  border: 'none',
  borderBottom: '1px solid var(--border-md)',
  background: 'transparent',
  textAlign: 'left',
  fontFamily: 'inherit',
  cursor: 'pointer',
}

const radioStyle = (on: boolean): React.CSSProperties => ({
  width: 22,
  height: 22,
  borderRadius: '50%',
  boxSizing: 'border-box',
  border: on ? '7px solid var(--brand-gold)' : '2px solid var(--text-3)',
})

const enlaceStyle: React.CSSProperties = {
  appearance: 'none',
  alignSelf: 'flex-start',
  minHeight: 44,
  padding: 0,
  border: 'none',
  background: 'transparent',
  color: 'var(--brand-on-bg)',
  fontFamily: 'inherit',
  fontSize: FONT_SIZE.small,
  fontWeight: 600,
  cursor: 'pointer',
}

const confirmarStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 10,
  padding: 12,
  borderRadius: 12,
  border: '1px solid var(--border-md)',
  background: 'var(--bg-surface)',
}

const botonConfirmarStyle = (principal: boolean): React.CSSProperties => ({
  appearance: 'none',
  flex: 1,
  minHeight: 44,
  borderRadius: 10,
  border: principal ? '1px solid var(--error-fg)' : '1px solid var(--border-md)',
  background: 'transparent',
  color: principal ? 'var(--error-fg)' : 'var(--text)',
  fontFamily: 'inherit',
  fontSize: FONT_SIZE.body,
  fontWeight: 600,
  cursor: 'pointer',
})
