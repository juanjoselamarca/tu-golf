'use client'

// src/app/organizador/nuevo/sections/ComoJueganSection.tsx
//
// «Cómo se juega» (paso 3 de 3, diseño v4, pantalla 3):
// - Formato: lista de opción única con la línea que lo explica (`FORMATOS_DEL_TORNEO`). Al elegir uno queda la
//   tarjeta «<Formato> · Cambiar» (mockup ver-ejemplo); un borrador que vuelve con un formato ya elegido parte así.
// - `children`: las variantes del formato, entre el formato y el hándicap (`VariantesDelFormato`, `MatchPlaySection`).
// - Hándicap Gross / Neto. Todos los formatos se juegan gross o neto; el neto de Match Play, Best Ball y Stableford
//   es del plan Pro (`modoPermitidoPorPlan`, misma regla que la ronda libre y el servidor).
// - Hándicap de juego (`HCP_PCT_OPCIONES`): solo neto y formato que lo admite. Va acá o, con `hcpDeJuegoAparte`, en
//   «Más opciones» (`HcpDeJuegoSection`). Cambiar a gross o a un formato de equipo lo vuelve a 100 en el mismo cambio
//   (`hcpPctEfectivo` es la única regla; publicar la vuelve a aplicar igual).
//
// Hoyos por ronda: paso «Cancha».
//
// «Editar torneo» usa esta misma sección: sus formatos son los que se pueden elegir al editar (`formatos`), lo que ya
// no se cambia va fijo con su motivo (`formatoFijo`, `modoFijo`) y el neto que el torneo ya tenía no se pierde por el
// plan (`conservaNeto`, la misma regla del servidor: el gate corre solo si cambia el juego).

import { useEffect, useState, type ReactNode } from 'react'
import type { TournamentConfig, TournamentFormat, ScoringMode } from '@/lib/draft/types'
import { useAccesoNeto } from '@/hooks/useAccesoNeto'
import { modoPermitidoPorPlan, netoBloqueadoPorPlan } from '@/golf/billing/modo-por-plan'
import type { NetoFeature } from '@/golf/billing/plans'
import { ProBadge } from '@/components/billing/ProBadge'
import { planesUrl } from '@/lib/planes-url'
import {
  HCP_PCT_DEFAULT,
  HCP_PCT_OPCIONES,
  esHcpPctValido,
  formatoAdmiteHcpPct,
  hcpPctEfectivo,
  hcpPctSugerido,
} from '@/golf/core/playing-handicap'
import { explicacionDelHcpPct } from '@/golf/torneo/edicion-del-torneo'
import { FORMATOS_DEL_TORNEO, type FormatoDelTorneo } from '../pasos/formatos'
import { rondasTrasCambioDeFormato } from '@/lib/draft/rounds-defaults'
import { avisoDeVueltaAlFront } from '@/golf/torneo/dos-formatos'
import { segmentadoStyle, segmentoStyle, tituloDeGrupoStyle } from '../pasos/estilos'
import { PreguntaConEjemplo } from '../pasos/VariantesDelFormato'
import { FORMATO_POR_DEFECTO } from '@/lib/draft/initial-config'
import { PildoraSugerido } from '@/components/PildoraSugerido'
import { FONT_SIZE } from '@/lib/font-size'

export interface ComoJueganSectionProps {
  config: TournamentConfig
  applyChange: (partial: Partial<TournamentConfig>) => void
  /** El hándicap de juego va en «Más opciones» (`HcpDeJuegoSection`), no bajo Gross / Neto. */
  hcpDeJuegoAparte?: boolean
  /** Entre el formato y el hándicap: las variantes del formato. */
  children?: ReactNode
  /** «Ver ejemplo» junto a «Hándicap»: en los formatos sin variantes (los de equipo) es la única pregunta. */
  onVerEjemploEnHandicap?: () => void
  /** Los formatos que se ofrecen (al editar, los de la misma estructura). Por defecto, los seis de crear. */
  formatos?: readonly FormatoDelTorneo[]
  /** Al editar: el formato fijo con su motivo, en lugar de la lista. */
  formatoFijo?: ReactNode
  /** Al editar: la modalidad fija con su motivo, en lugar de Gross / Neto. */
  modoFijo?: ReactNode
  /** Al editar un torneo que ya era neto: el plan no lo quita (el servidor tampoco). */
  conservaNeto?: boolean
}

/** El modo que el plan deja usar en este formato (mientras el plan carga no se bloquea nada: decide el servidor). */
function usePlanDelModo(config: TournamentConfig, conservaNeto = false) {
  const accesoNeto = useAccesoNeto()
  // Mientras el plan carga no se bloquea ni se corrige nada: el servidor
  // (`create-tournament`) es la autoridad y responde 403 si no corresponde.
  const planPermite = (feature: NetoFeature) => conservaNeto || accesoNeto.loading || accesoNeto.puedeUsar(feature)
  const netoLocked = netoBloqueadoPorPlan(config.format, planPermite)
  const modoPermitido = modoPermitidoPorPlan(config.format, config.modo, planPermite)
  return { planPermite, netoLocked, modoPermitido }
}

export function ComoJueganSection({
  config, applyChange, hcpDeJuegoAparte = false, children, onVerEjemploEnHandicap, formatos = FORMATOS_DEL_TORNEO,
  formatoFijo, modoFijo, conservaNeto = false,
}: ComoJueganSectionProps) {
  const { planPermite, netoLocked, modoPermitido } = usePlanDelModo(config, conservaNeto)

  // El modo vive en el borrador (autosave), no se puede derivar: si el plan
  // resuelve bloqueado con un neto ya guardado (borrador duplicado, plan
  // vencido), se corrige a gross una vez. Gross nunca se bloquea, así que
  // esto no puede rebotar.
  useEffect(() => {
    if (modoPermitido !== config.modo) {
      applyChange({ modo: modoPermitido, ...hcpPctTrasCambio(config.hcp_pct, config.format, modoPermitido) })
    }
  }, [modoPermitido, config.modo, config.format, config.hcp_pct, applyChange])

  // El formato nuevo no se juega por el Back 9 y el torneo volvió a salir por el 1: se dice, no pasa en silencio.
  const [volvioAlFront, setVolvioAlFront] = useState<string | null>(null)
  // La lista de formatos se ve hasta que se elige uno; después, la tarjeta con «Cambiar».
  const [listaAbierta, setListaAbierta] = useState(() => (config.format || FORMATO_POR_DEFECTO) === FORMATO_POR_DEFECTO)

  const setFormat = (format: TournamentFormat) => {
    setListaAbierta(false)
    if (format === config.format) return
    const partial: Partial<TournamentConfig> = { format }
    const rondas = rondasTrasCambioDeFormato(config.rounds ?? [], format)
    if (rondas) partial.rounds = rondas
    setVolvioAlFront(rondas ? avisoDeVueltaAlFront(format) : null)
    // Cambiar de formato no puede dejar seleccionado un neto que el plan no
    // permite en el formato nuevo (Stroke Play Neto → Match Play sin Pro).
    const modo = modoPermitidoPorPlan(format, config.modo, planPermite)
    if (modo !== config.modo) partial.modo = modo
    Object.assign(partial, hcpPctTrasCambio(config.hcp_pct, format, modo))
    // Match Play tiene modo exclusivo (gross XOR neto): los premios con
    // kind explícito ya no aplican. Limpiamos para no dejar state stale
    // en config.prizes (JSONB en tournament_drafts) que confunda al
    // mapPrizeForInsert o a futuros consumers del draft.
    if (format === 'match_play' && config.prizes?.some((p) => p.kind != null)) {
      // null, no undefined: undefined no viaja en el PATCH y el server
      // conservaba el kind viejo.
      partial.prizes = config.prizes.map((p) => ({ ...p, kind: null }))
    }
    applyChange(partial)
  }

  const setModo = (modo: ScoringMode) => {
    if (modo === 'neto' && netoLocked) {
      // Mismo comportamiento que la ronda libre: el neto bloqueado lleva a
      // los planes, y su "Volver" trae de vuelta a este borrador.
      window.location.href = planesUrl(window.location.pathname + window.location.search)
      return
    }
    applyChange({ modo, ...hcpPctTrasCambio(config.hcp_pct, config.format, modo) })
  }

  const etiquetaDelFormato = FORMATOS_DEL_TORNEO.find((f) => f.value === config.format)?.label ?? config.format

  return (
    <section style={seccionStyle}>
      {formatoFijo ?? <div role="radiogroup" aria-labelledby="t-formato-titulo" style={groupStyle}>
        <span id="t-formato-titulo" style={tituloDeGrupoStyle}>Formato</span>
        {listaAbierta ? (
          <div style={listaFormatosStyle}>
            {formatos.map((opt) => {
              const elegido = config.format === opt.value
              return (
                <button
                  type="button"
                  role="radio"
                  key={opt.value}
                  aria-checked={elegido}
                  aria-label={opt.label}
                  aria-describedby={`t-formato-${opt.value}`}
                  style={formatoStyle}
                  onClick={() => setFormat(opt.value)}
                >
                  <span aria-hidden="true" style={radioStyle(elegido)}>
                    {elegido && <span style={puntoStyle} />}
                  </span>
                  <span style={formatoTextoStyle}>
                    <span style={formatoNombreStyle}>{opt.label}</span>
                    <span id={`t-formato-${opt.value}`} style={formatoDescripcionStyle}>{opt.descripcion}</span>
                  </span>
                </button>
              )
            })}
          </div>
        ) : (
          <div style={tarjetaDelFormatoStyle}>
            <span role="radio" aria-checked="true" tabIndex={-1} style={tarjetaNombreStyle}>{etiquetaDelFormato}</span>
            <button type="button" aria-label="Cambiar formato" onClick={() => setListaAbierta(true)} style={cambiarStyle}>
              Cambiar
            </button>
          </div>
        )}
        {volvioAlFront && (
          <p role="status" style={avisoDelNueveStyle}>
            {volvioAlFront}
          </p>
        )}
      </div>}

      {children}

      {modoFijo ?? <div style={groupStyle} id="t-modo" role="group" aria-labelledby="t-modo-titulo">
        <PreguntaConEjemplo id="t-modo-titulo" texto="Hándicap" onVerEjemplo={onVerEjemploEnHandicap} />
        <div style={segmentadoStyle}>
          <button
            type="button"
            aria-pressed={modoPermitido === 'gross'}
            style={segmentoStyle(modoPermitido === 'gross')}
            onClick={() => setModo('gross')}
          >
            Gross
          </button>
          <button
            type="button"
            aria-pressed={modoPermitido === 'neto'}
            aria-disabled={netoLocked || undefined}
            aria-label={netoLocked ? 'Neto, requiere plan Pro' : undefined}
            style={segmentoStyle(modoPermitido === 'neto')}
            onClick={() => setModo('neto')}
          >
            Neto
            {netoLocked && (
              <span style={{ marginLeft: 6 }}>
                <ProBadge tier="pro" variant="filled" size={10} />
              </span>
            )}
          </button>
        </div>
        {netoLocked && (
          <span style={hintStyle}>El modo Neto de este formato es del plan Pro.</span>
        )}
      </div>}

      {!hcpDeJuegoAparte && <HcpDeJuego config={config} applyChange={applyChange} modo={modoPermitido} />}
    </section>
  )
}

/** El hándicap de juego en «Más opciones»: solo con neto y un formato que lo admite; si no, nada. */
export function HcpDeJuegoSection({ config, applyChange, conservaNeto = false, conSugerido = false }: Pick<ComoJueganSectionProps, 'config' | 'applyChange' | 'conservaNeto'> & {
  /** El % que el formato sugiere lleva la píldora «sugerido» (al editar, como lo mostraba el editor). */
  conSugerido?: boolean
}) {
  const { modoPermitido } = usePlanDelModo(config, conservaNeto)
  return <HcpDeJuego config={config} applyChange={applyChange} modo={modoPermitido} conSugerido={conSugerido} />
}

function HcpDeJuego({ config, applyChange, modo, conSugerido = false }: Pick<ComoJueganSectionProps, 'config' | 'applyChange'> & { modo: ScoringMode; conSugerido?: boolean }) {
  if (modo !== 'neto' || !formatoAdmiteHcpPct(config.format)) return null
  const hcpPctActual = esHcpPctValido(config.hcp_pct) ? config.hcp_pct : HCP_PCT_DEFAULT
  const sugerido = conSugerido ? hcpPctSugerido(config.format) : null
  return (
    <div role="group" aria-labelledby="t-hcp-pct-label" aria-describedby="t-hcp-pct-hint" style={groupStyle}>
      <span id="t-hcp-pct-label" style={labelStyle}>Hándicap de juego</span>
      <div style={chipRowStyle}>
        {HCP_PCT_OPCIONES.map((pct) => (
          <button
            type="button"
            key={pct}
            aria-pressed={hcpPctActual === pct}
            aria-label={pct === sugerido ? `${pct} %, sugerido` : undefined}
            style={{ ...chipStyle(hcpPctActual === pct, false), ...(pct === sugerido ? chipConPildoraStyle : {}) }}
            onClick={() => applyChange({ hcp_pct: pct })}
          >
            {pct} %
            {pct === sugerido && <PildoraSugerido />}
          </button>
        ))}
      </div>
      <span id="t-hcp-pct-hint" style={hintStyle}>
        {explicacionDelHcpPct(config.format)}
      </span>
    </div>
  )
}

/**
 * El porcentaje que corresponde después de cambiar formato o modo: pasar a
 * gross, a scramble o a foursome lo deja en 100 (`hcpPctEfectivo`). Sin
 * `hcp_pct` en el borrador no hay nada que corregir.
 */
function hcpPctTrasCambio(
  actual: number | undefined,
  format: TournamentFormat,
  modo: ScoringMode,
): Partial<TournamentConfig> {
  if (actual == null) return {}
  const efectivo = hcpPctEfectivo({ formato: format, modo, hcpPct: actual })
  return efectivo === actual ? {} : { hcp_pct: efectivo }
}

const chipConPildoraStyle: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: 6 }

const hintStyle: React.CSSProperties = {
  fontSize: FONT_SIZE.caption,
  color: 'var(--text-secondary)',
}

const seccionStyle: React.CSSProperties = {
  fontFamily: '"DM Sans", sans-serif',
  display: 'flex',
  flexDirection: 'column',
  gap: 22,
}

const listaFormatosStyle: React.CSSProperties = { display: 'flex', flexDirection: 'column' }

// Cada formato es una fila de 64 px con filete abajo (lista del mockup), no una tarjeta.
/** La tarjeta del formato elegido (mockup `.selF`): borde de oro, nombre y «Cambiar». */
const tarjetaDelFormatoStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 12,
  minHeight: 56,
  padding: '0 4px 0 14px',
  border: '2px solid var(--brand-gold)',
  borderRadius: 12,
  background: 'var(--input-bg, var(--bg-surface))',
}

const tarjetaNombreStyle: React.CSSProperties = { fontSize: FONT_SIZE.body, fontWeight: 600, color: 'var(--text)', outline: 'none' }

const cambiarStyle: React.CSSProperties = {
  appearance: 'none',
  minHeight: 44,
  minWidth: 44,
  padding: '0 10px',
  border: 'none',
  background: 'transparent',
  color: 'var(--brand-on-bg)',
  fontFamily: 'inherit',
  fontSize: FONT_SIZE.small,
  fontWeight: 600,
  cursor: 'pointer',
}

const formatoStyle: React.CSSProperties = {
  appearance: 'none',
  display: 'flex',
  alignItems: 'center',
  gap: 16,
  minHeight: 64,
  padding: '8px 0',
  border: 'none',
  borderBottom: '1px solid var(--border-md)',
  background: 'transparent',
  textAlign: 'left',
  fontFamily: 'inherit',
  cursor: 'pointer',
}

const radioStyle = (elegido: boolean): React.CSSProperties => ({
  flex: 'none',
  display: 'grid',
  placeItems: 'center',
  width: 26,
  height: 26,
  borderRadius: '50%',
  border: elegido ? 'none' : '2px solid var(--text-3)',
  background: elegido ? 'var(--brand-gold)' : 'transparent',
})

const puntoStyle: React.CSSProperties = { width: 9, height: 9, borderRadius: '50%', background: '#fff' }

const formatoTextoStyle: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }

const formatoNombreStyle: React.CSSProperties = { fontSize: FONT_SIZE.h2, fontWeight: 500, color: 'var(--text)' }

const formatoDescripcionStyle: React.CSSProperties = { fontSize: FONT_SIZE.body, color: 'var(--text-2)' }

const avisoDelNueveStyle: React.CSSProperties = { margin: 0, fontSize: FONT_SIZE.body, lineHeight: 1.4, color: 'var(--text)' }

const groupStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
}

const labelStyle: React.CSSProperties = {
  fontSize: FONT_SIZE.caption,
  fontWeight: 500,
  color: 'var(--text-secondary)',
}

const chipRowStyle: React.CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  gap: 8,
}

function chipStyle(active: boolean, disabled: boolean): React.CSSProperties {
  // El oro enmarca, no rellena (DESIGN.md P7): el elegido lleva el filete de oro y un velo
  // apenas tibio; el texto sigue en --text. El borde del resto lo fija DraftEditorStyles (3:1).
  return {
    minHeight: 44,
    padding: '8px 14px',
    borderRadius: 8,
    border: active ? '1.5px solid var(--brand-on-bg)' : '1px solid var(--border)',
    background: active ? 'var(--gold-soft)' : 'var(--input-bg)',
    color: 'var(--text-primary)',
    fontFamily: '"DM Sans", sans-serif',
    fontSize: FONT_SIZE.small,
    fontWeight: active ? 600 : 500,
    cursor: disabled ? 'not-allowed' : 'pointer',
    opacity: disabled ? 0.45 : 1,
    transition: 'background 150ms ease, border-color 150ms ease',
  }
}
