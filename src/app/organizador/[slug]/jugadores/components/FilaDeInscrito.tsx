'use client'

// Un inscrito en la pestaña Inscritos (diseño v26 · 2): aro del color de su lado, nombre, tee (chip que se cambia acá)
// y sus dos números, índice y HCP («escribes uno, sale el otro», torneo WHS). Equipo, grupo y WD/DQ se abren al tocar
// el nombre. Reemplaza la tabla de jugadores y la sección de tees: era el mismo inscrito en dos listas.

import { aclaracionDelHcpDelJugador } from '@/golf/torneo/hcp-visible-del-torneo'
import { Fragment, useId, useState } from 'react'
import { Avatar } from '@/components/ui/Avatar'
import { ChevronDown, Loader2 } from '@/components/icons'
import { playerGenderOf, resolvePlayerTee, type CourseTeeRow } from '@/golf/courses/resolve-player-tee'
import { nombreVisibleDelTee, teesParaElegir, textoDelTeePorDefecto } from '@/golf/courses/opciones-de-tee'
import { swatchDeTee } from '@/golf/courses/tee-colors'
import { esModoHcpWhs, sinIndiceEnNingunaParte } from '@/golf/core/compute-player-course-hcp'
import { hcpVisibleDelInscrito, indiceDesdeHcpVisibleDelInscrito, type CatalogoDeHoyos, type TorneoParaHcpVisible } from '@/golf/core/hcp-visible-del-inscrito'
import { formatearIndice, presentacionHandicapInscrito } from '@/golf/handicap-index-range'
import { inscritoAprobado, torneoAdmiteCambiosDeInscritos } from '@/golf/tournament-status'
import type { LadoDeCopa } from '@/golf/formats/copa-match-play'
import type { LadoDeLaCopa } from '@/lib/data/tournaments/copa'
import { ladoDeLaCategoria } from '@/lib/data/tournaments/copa'
import { playerName } from '@/lib/data/tournaments/motivo-para-no-iniciar'
import { EQUIPO_DE_COPA } from '@/lib/torneo/colores-de-copa'
import { CeldaHandicapInscrito, CeldaHcpDelInscrito } from '../../components/CeldaHandicapInscrito'
import type { UseHcpEditorReturn } from '../../scoring/hooks/useHcpEditor'
import { inputStyle } from '../styles'
import { ChipDelEquipo } from './ChipDelEquipo'
import type { Category, Player, TournamentGroup } from '../types'

/** Lo que todas las filas comparten (torneo, tees, editores y acciones). */
export interface ContextoDeFila {
  tournamentStatus: string
  hcpCalcMode: string | null | undefined
  editor: UseHcpEditorReturn
  /** Tee global y cancha del torneo: con esto se calcula el HCP como el motor. */
  torneoHcp: TorneoParaHcpVisible
  courseTees: CourseTeeRow[]
  /** Hoyos de la cancha: el par contra el que mide el motor en la escala visible (no la ficha). */
  catalogo: CatalogoDeHoyos
  /** Los tees ya se leyeron: antes no se muestra ni se convierte un HCP (caería a los ratings de la cancha). */
  teesCargados: boolean
  /** El tee se cambia acá (antes de iniciar, o en juego con tees manuales). */
  teeEditable: boolean
  teesGuardando: ReadonlySet<string>
  teesErrores: ReadonlyMap<string, string>
  onTee: (playerId: string, teeId: string | null) => void
  lados: Record<LadoDeCopa, LadoDeLaCopa> | null
  categories: Category[]
  /** «Equipo» en una copa, «Categoría» en el resto. */
  rotuloCategoria: string
  onCategoria: (player: Player, categoryId: string | null) => void
  guardandoCategoriaIds: ReadonlySet<string>
  groups: TournamentGroup[]
  notaGruposFijos: string | null
  grupoDe: (playerId: string) => string
  /** Por qué el select «Grupo» no ofrece ese grupo al inscrito («lleno», «ya tiene <Equipo>»); null = se puede. */
  grupoNoDisponible: (playerId: string, g: TournamentGroup) => string | null
  onGrupo: (playerId: string, groupId: string) => void
  onWithdraw: (playerId: string) => Promise<void> | void
  onDisqualify: (playerId: string) => Promise<void> | void
}

const nombreDe = (p: Player) => playerName(p)

const insignia = { marginLeft: 8, fontSize: 13, fontWeight: 700, padding: '2px 6px', borderRadius: 4, letterSpacing: '0.04em' } as const

function ChipDelTee({ p, c, nombre }: { p: Player; c: ContextoDeFila; nombre: string }) {
  const entrada = {
    playerTeeId: p.tee_id ?? null,
    categoryDefaultTeeColor: p.categories?.default_tee_color ?? null,
    tournamentTeesGlobal: c.torneoHcp.tees,
    courseTees: c.courseTees,
    playerGender: playerGenderOf(p),
  }
  const { tee } = resolvePlayerTee(entrada)
  // Lo que se le aplicaría sin tee propio: la primera opción lo dice («El del torneo (Blanco)») en vez de «hereda».
  const porDefecto = textoDelTeePorDefecto(resolvePlayerTee({ ...entrada, playerTeeId: null }), c.courseTees)
  const muestra = swatchDeTee(tee?.nombre)
  const guardando = c.teesGuardando.has(p.id)
  const editable = c.teeEditable && inscritoAprobado(p.status)
  const punto = tee
    ? { background: muestra?.swatch ?? 'var(--text-3)', border: `1.5px solid ${muestra?.border ?? 'transparent'}` }
    : { background: 'transparent', border: '1.5px solid currentColor' }
  return (
    <label style={{
      position: 'relative', display: 'inline-flex', alignItems: 'center', gap: 8, minHeight: 44, padding: '0 14px',
      borderRadius: 999, border: tee ? '1px solid var(--border-md)' : '1px dashed var(--border-md)', fontSize: 15,
      color: tee ? 'var(--text)' : 'var(--text-2)', cursor: editable ? (guardando ? 'wait' : 'pointer') : 'default',
      opacity: guardando ? 0.6 : 1,
    }}>
      <span aria-hidden style={{ width: 12, height: 12, borderRadius: '50%', flexShrink: 0, boxSizing: 'border-box', ...punto }} />
      {/* «Rojo · Damas» en una línea: partido en dos, el chip doblaba el alto de la fila. */}
      <span style={{ whiteSpace: 'nowrap' }}>{tee ? nombreVisibleDelTee(tee, c.courseTees) : 'Elegir tee'}</span>
      {editable && (guardando ? <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} /> : <ChevronDown size={14} />)}
      {editable && (
        <select
          value={p.tee_id ?? ''}
          disabled={guardando}
          onChange={(e) => c.onTee(p.id, e.target.value || null)}
          aria-label={`Tee de ${nombre}`}
          // inset -1: cubre también el borde del chip; con 0 el área tocable medía 42 px de alto.
          style={{ position: 'absolute', inset: -1, opacity: 0, cursor: 'pointer', appearance: 'none', fontSize: 16 }}
        >
          <option value="">{porDefecto}</option>
          {teesParaElegir(c.courseTees).map((g, i) => {
            const opciones = g.opciones.map(({ tee: t, etiqueta }) => <option key={t.id} value={t.id}>{etiqueta}</option>)
            return g.titulo ? <optgroup key={g.titulo} label={g.titulo}>{opciones}</optgroup> : <Fragment key={`sin-titulo-${i}`}>{opciones}</Fragment>
          })}
        </select>
      )}
    </label>
  )
}

function OpcionesDeLaFila({ p, c, nombre }: { p: Player; c: ContextoDeFila; nombre: string }) {
  const [ocupado, setOcupado] = useState(false)
  const admite = torneoAdmiteCambiosDeInscritos(c.tournamentStatus)
  const eligeCategoria = c.categories.length >= 2 && admite
  const accion = async (fn: (id: string) => Promise<void> | void) => {
    setOcupado(true)
    try { await fn(p.id) } finally { setOcupado(false) }
  }
  const boton = (peligro: boolean) => ({
    minHeight: 44, padding: '0 16px', borderRadius: 8, fontSize: 14, fontWeight: 600, cursor: ocupado ? 'not-allowed' : 'pointer',
    opacity: ocupado ? 0.5 : 1, background: peligro ? 'var(--error-bg)' : 'transparent',
    border: `1px solid ${peligro ? 'var(--error-border)' : 'var(--border-md)'}`, color: peligro ? 'var(--error-fg)' : 'var(--text)',
  })
  const rotulo = { fontSize: 13, color: 'var(--text-2)', fontWeight: 500, display: 'block', marginBottom: 4 }
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end', paddingTop: 12 }}>
      {c.categories.length >= 2 && (
        <label style={{ flex: '1 1 140px' }}>
          <span style={rotulo}>{c.rotuloCategoria}</span>
          {eligeCategoria ? (
            <select
              aria-label={`${c.rotuloCategoria} de ${nombre}`}
              value={p.category_id ?? ''}
              disabled={c.guardandoCategoriaIds.has(p.id)}
              aria-busy={c.guardandoCategoriaIds.has(p.id)}
              onChange={(e) => c.onCategoria(p, e.target.value || null)}
              style={{ ...inputStyle, width: '100%', minHeight: 44, ...(c.guardandoCategoriaIds.has(p.id) ? { opacity: 0.5 } : {}) }}
            >
              <option value="">Sin {c.rotuloCategoria.toLowerCase()}</option>
              {c.categories.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}
            </select>
          ) : <span style={{ color: 'var(--text)' }}>{p.categories?.name ?? '—'}</span>}
        </label>
      )}
      {c.groups.length > 0 && (
        <label style={{ flex: '1 1 140px' }}>
          <span style={rotulo}>Grupo</span>
          {c.notaGruposFijos ? (
            // Grupos fijos: el nombre como texto pleno (legible al sol), no un select apagado.
            <span style={{ color: 'var(--text)', fontSize: 15, fontWeight: 500 }}>{c.groups.find((g) => g.id === c.grupoDe(p.id))?.name ?? 'Sin grupo'}</span>
          ) : (
            <select aria-label={`Grupo de ${nombre}`} value={c.grupoDe(p.id)} onChange={(e) => c.onGrupo(p.id, e.target.value)} style={{ ...inputStyle, width: '100%', minHeight: 44 }}>
              <option value="">Sin grupo</option>
              {c.groups.map((g) => {
                // Lleno, o en una copa con su equipo ya en el match: se ve, pero no se elige (el inicio lo rechazaría).
                const motivo = c.grupoNoDisponible(p.id, g)
                return <option key={g.id} value={g.id} disabled={motivo != null}>{motivo ? `${g.name} (${motivo})` : g.name}</option>
              })}
            </select>
          )}
        </label>
      )}
      {c.tournamentStatus !== 'closed' && inscritoAprobado(p.status) && (
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" onClick={() => void accion(c.onWithdraw)} disabled={ocupado} aria-label={`Retirar a ${nombre} (WD)`} style={boton(false)}>WD</button>
          {c.tournamentStatus === 'in_progress' && (
            <button type="button" onClick={() => void accion(c.onDisqualify)} disabled={ocupado} aria-label={`Descalificar a ${nombre} (DQ)`} style={boton(true)}>DQ</button>
          )}
        </div>
      )}
    </div>
  )
}

export function FilaDeInscrito({ p, c }: { p: Player; c: ContextoDeFila }) {
  const [abierta, setAbierta] = useState(false)
  const idOpciones = useId()
  const nombre = nombreDe(p)
  const whs = esModoHcpWhs(c.hcpCalcMode)
  const nueveQueJuega = aclaracionDelHcpDelJugador(c.torneoHcp.escala, c.hcpCalcMode)
  const aprobado = inscritoAprobado(p.status)
  const admite = torneoAdmiteCambiosDeInscritos(c.tournamentStatus) && aprobado
  const falta = aprobado && sinIndiceEnNingunaParte(p, c.hcpCalcMode)
  const lado = ladoDeLaCategoria(p.category_id, c.lados)
  // WHS: sin índice inscrito juega con el del perfil (se copia al iniciar), así que ese es el que da su HCP.
  const indice = p.handicap_at_registration ?? (whs ? p.profiles?.indice ?? null : null)
  const inscritoHcp = {
    tee_id: p.tee_id ?? null, genero: p.genero ?? null,
    categories: p.categories ? { default_tee_color: p.categories.default_tee_color ?? null, gender: p.categories.gender ?? null } : null,
  }
  const hcp = whs && c.teesCargados ? hcpVisibleDelInscrito(indice, inscritoHcp, c.torneoHcp, c.courseTees, c.catalogo) : null
  const aIndice = whs && admite && c.teesCargados && c.torneoHcp.courses
    ? (h: number) => indiceDesdeHcpVisibleDelInscrito(h, inscritoHcp, c.torneoHcp, c.courseTees, c.catalogo)
    : null
  const error = c.teesErrores.get(p.id)

  const numeroInscrito = admite ? (
    <CeldaHandicapInscrito
      playerId={p.id} nombre={nombre} inscrito={p.handicap_at_registration} editor={c.editor} hcpCalcMode={c.hcpCalcMode} falta={falta}
      respaldo={whs && p.profiles?.indice != null ? formatearIndice(p.profiles.indice) : '--'}
    />
  ) : (
    <span style={{ display: 'inline-flex', minWidth: 56, minHeight: 44, alignItems: 'center', justifyContent: 'center', color: 'var(--text-2)', fontVariantNumeric: 'tabular-nums' }}>
      {indice != null ? presentacionHandicapInscrito(c.hcpCalcMode).formatear(indice) : '--'}
    </span>
  )

  return (
    <li role="row" style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)', opacity: aprobado ? 1 : 0.7 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'auto minmax(0, 1fr) auto', gap: 12, alignItems: 'center' }}>
        <span role="cell" aria-hidden style={{ borderRadius: '50%', padding: 2, border: `2.5px solid ${lado ? EQUIPO_DE_COPA[lado].relleno : 'var(--border-md)'}`, display: 'inline-flex' }}>
          <Avatar name={nombre} size="sm" />
        </span>
        <div role="cell" style={{ minWidth: 0 }}>
          <button
            type="button"
            onClick={() => setAbierta((a) => !a)}
            aria-expanded={abierta}
            aria-controls={abierta ? idOpciones : undefined}
            aria-label={`Opciones de ${nombre}`}
            style={{ display: 'flex', alignItems: 'center', gap: 4, minHeight: 44, maxWidth: '100%', background: 'transparent', border: 0, padding: 0, cursor: 'pointer', color: 'var(--text)', fontSize: 17, fontWeight: 600, textAlign: 'left' }}
          >
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{nombre}</span>
            <ChevronDown size={16} aria-hidden style={{ flexShrink: 0, color: 'var(--text-2)', transform: abierta ? 'rotate(180deg)' : undefined }} />
            {p.status === 'withdrawn' && <span style={{ ...insignia, background: 'rgba(148,168,192,0.15)', color: 'var(--text-2)' }}>WD</span>}
            {p.status === 'disqualified' && <span style={{ ...insignia, background: 'var(--error-bg)', color: 'var(--error-fg)' }}>DQ</span>}
          </button>
          {(c.courseTees.length > 0 || c.lados) && (
            // Tee y equipo en una fila que se parte a 390 px antes que apretar el nombre.
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
              {c.courseTees.length > 0 && <ChipDelTee p={p} c={c} nombre={nombre} />}
              {c.lados && <ChipDelEquipo lado={lado} lados={c.lados} />}
            </div>
          )}
          {falta && <div style={{ color: 'var(--error-fg)', fontSize: 15, marginTop: 4 }}>Falta índice o HCP</div>}
          {error && <div role="alert" style={{ color: 'var(--error-fg)', fontSize: 13, marginTop: 4 }}>No se guardó el tee: {error}</div>}
        </div>
        <div role="cell" style={{ display: 'flex', gap: 8 }}>
          {numeroInscrito}
          {whs && (
            // El nueve del HCP va bajo su casilla, en cursiva (inbox Juanjo 09-dic): «Front 9» o «Back 9», nada a 18.
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
              <CeldaHcpDelInscrito playerId={p.id} nombre={nombre} inscrito={p.handicap_at_registration} hcp={hcp} aIndice={aIndice} editor={c.editor} falta={falta} escala={nueveQueJuega} />
              {nueveQueJuega && <span aria-hidden data-testid="escala-del-hcp" style={{ fontSize: 12, fontStyle: 'italic', color: 'var(--text-2)', whiteSpace: 'nowrap' }}>{nueveQueJuega}</span>}
            </div>
          )}
        </div>
      </div>
      {abierta && <div id={idOpciones}><OpcionesDeLaFila p={p} c={c} nombre={nombre} /></div>}
    </li>
  )
}
