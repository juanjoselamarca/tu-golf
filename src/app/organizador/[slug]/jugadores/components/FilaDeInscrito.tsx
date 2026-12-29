'use client'

// Un inscrito en la pestaña Inscritos (diseño v4 · pantalla 6): nombre, tee (chip que se cambia acá, punteado si es
// sugerido) y sus dos números, índice y HCP («escribes uno, sale el otro», torneo WHS). Equipo, grupo y WD/DQ se abren
// al tocar el nombre. El equipo lo dice el grupo de la lista (`ListaDeInscritos`), no cada fila.

import { aclaracionDelHcpDelJugador } from '@/golf/torneo/hcp-visible-del-torneo'
import { Fragment, useId, useState } from 'react'
import { Loader2 } from '@/components/icons'
import { playerGenderOf, resolvePlayerTee, type CourseTeeRow } from '@/golf/courses/resolve-player-tee'
import { teeDelInscrito, type TeeDelInscrito } from '@/golf/courses/tee-sugerido'
import type { ConfirmacionDeTees } from '../hooks/useConfirmarTeesSugeridos'
import { MOTIVO_TEE_SIN_RATING, nombreVisibleDelTee, teesParaElegir, textoDelTeePorDefecto } from '@/golf/courses/opciones-de-tee'
import { swatchDeTee } from '@/golf/courses/tee-colors'
import { esModoHcpWhs, sinIndiceEnNingunaParte } from '@/golf/core/compute-player-course-hcp'
import { datoDeHandicapDelInscrito, hcpVisibleDelInscrito, indiceDesdeHcpVisibleDelInscrito, type CatalogoDeHoyos, type TorneoParaHcpVisible } from '@/golf/core/hcp-visible-del-inscrito'
import { formatearIndice, presentacionHandicapInscrito } from '@/golf/handicap-index-range'
import { inscritoAprobado, torneoAdmiteCambiosDeInscritos } from '@/golf/tournament-status'
import type { LadoDeCopa } from '@/golf/formats/copa-match-play'
import type { LadoDeLaCopa } from '@/lib/data/tournaments/copa'
import { playerName } from '@/lib/data/tournaments/motivo-para-no-iniciar'
import { CeldaHandicapInscrito, CeldaHcpDelInscrito } from '../../components/CeldaHandicapInscrito'
import type { UseHcpEditorReturn } from '../../scoring/hooks/useHcpEditor'
import { inputStyle } from '../styles'
import type { Category, Player, TournamentGroup } from '../types'

/** Lo que todas las filas comparten (torneo, tees, editores y acciones). */
export interface ContextoDeFila {
  tournamentStatus: string
  hcpCalcMode: string | null | undefined
  /** Torneo gross (`sinTeeSoloInforma`): un sin tee se ve en gris, no falta ni impide iniciar (decisión de Juanjo, 18-dic). */
  sinTeeSoloInforma: boolean
  /** El torneo se juega en neto: solo ahí falta el índice. */
  esNeto: boolean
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
  /** «Confirmar los N sugeridos» (`useConfirmarTeesSugeridos`): los pendientes, la acción y su estado. */
  sugeridos: ConfirmacionDeTees
  /** Alto de la barra fija de abajo: «Confirmar los N sugeridos» se queda pegado justo encima. */
  altoBarra: number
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

/**
 * El tee del inscrito (pantalla 6 del diseño v4): círculo con el color del tee y su nombre. Borde punteado = la app lo
 * sugiere (su categoría o el del torneo, `teeDelInscrito`) y falta confirmarlo; borde lleno = lo eligió el organizador;
 * «Elegir tee» en rojo = ninguno le calza (frena el inicio en neto WHS; en neto crudo avisa sin frenar); en gris en
 * un torneo gross: informa, no frena. Se cambia tocándolo.
 */
function ChipDelTee({ p, c, nombre, estado }: { p: Player; c: ContextoDeFila; nombre: string; estado: TeeDelInscrito }) {
  const entrada = {
    playerTeeId: null,
    categoryDefaultTeeColor: p.categories?.default_tee_color ?? null,
    tournamentTeesGlobal: c.torneoHcp.tees,
    courseTees: c.courseTees,
    playerGender: playerGenderOf(p),
  }
  // Lo que se le aplicaría sin tee propio: la primera opción lo dice («El del torneo (Blanco)») en vez de «hereda».
  const porDefecto = textoDelTeePorDefecto(resolvePlayerTee(entrada), c.courseTees)
  const tee = estado.estado === 'sin_tee' ? null : estado.tee
  const muestra = swatchDeTee(tee?.nombre)
  // Mientras se confirman los sugeridos el chip no se toca: un tee elegido entre medio no se pisa, pero se vería saltar.
  const guardando = c.teesGuardando.has(p.id) || c.sugeridos.confirmando
  const editable = c.teeEditable && inscritoAprobado(p.status)
  const sugerido = estado.estado === 'sugerido'
  // Sin tee: rojo en neto; gris en gross (--text-2 da ≥4,5:1 en claro y en oscuro).
  const tonoSinTee = c.sinTeeSoloInforma ? 'var(--text-2)' : 'var(--error-fg)'
  return (
    <label
      data-tee={estado.estado}
      style={{
        position: 'relative', display: 'inline-flex', alignItems: 'center', gap: 8, height: 36, padding: '0 14px',
        borderRadius: 999, fontSize: 15, whiteSpace: 'nowrap', boxSizing: 'border-box',
        // El borde (punteado o lleno) es lo que distingue sugerido de confirmado: --text-3 da ≥3:1 en claro y en oscuro.
        border: tee ? `1px ${sugerido ? 'dashed' : 'solid'} var(--text-3)` : c.sinTeeSoloInforma ? '1px solid var(--text-3)' : '1.5px solid var(--error-fg)',
        background: tee && !sugerido ? 'var(--bg-surface)' : 'transparent',
        color: tee ? 'var(--text)' : tonoSinTee, fontWeight: tee || c.sinTeeSoloInforma ? 500 : 600,
        cursor: editable ? (guardando ? 'wait' : 'pointer') : 'default', opacity: guardando ? 0.6 : 1,
      }}
    >
      {tee && (
        <span aria-hidden style={{
          width: 12, height: 12, borderRadius: '50%', flexShrink: 0, boxSizing: 'border-box',
          background: muestra?.swatch ?? 'var(--text-3)', border: `1.5px solid ${muestra?.border ?? 'transparent'}`,
        }} />
      )}
      {/* «Rojo · Damas» en una línea: partido en dos, el chip doblaba el alto de la fila. */}
      <span>{tee ? nombreVisibleDelTee(tee, c.courseTees) : 'Elegir tee'}</span>
      {guardando && <Loader2 size={14} aria-hidden style={{ animation: 'spin 1s linear infinite' }} />}
      {editable && (
        <select
          value={p.tee_id ?? ''}
          disabled={guardando}
          onChange={(e) => c.onTee(p.id, e.target.value || null)}
          aria-label={`Tee de ${nombre}${sugerido ? ' (sugerido)' : ''}`}
          // El chip mide 36 a la vista; el área tocable, 46 (inset −5 arriba y abajo).
          style={{ position: 'absolute', inset: '-5px -1px', opacity: 0, cursor: 'pointer', appearance: 'none', fontSize: 16 }}
        >
          <option value="">{porDefecto}</option>
          {teesParaElegir(c.courseTees).map((g, i) => {
            // Sin rating o slope no da HCP (cuenta como «sin tee»): se ve, deshabilitado y con el motivo.
            const opciones = g.opciones.map(({ tee: t, etiqueta, elegible }) => (
              <option key={t.id} value={t.id} disabled={!elegible}>{elegible ? etiqueta : `${etiqueta} · ${MOTIVO_TEE_SIN_RATING}`}</option>
            ))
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

/**
 * Un inscrito (pantalla 6 del diseño v4): nombre, tee, índice y HCP en las columnas de la lista (`subgrid`: los chips y
 * los números quedan alineados entre filas). El HCP es el del motor con su tee (`hcpVisibleDelInscrito`); sin tee, «—»:
 * todavía no hay con qué calcularlo y el torneo no se puede iniciar. Tocar el nombre abre equipo, grupo y WD/DQ.
 */
export function FilaDeInscrito({ p, c }: { p: Player; c: ContextoDeFila }) {
  const [abierta, setAbierta] = useState(false)
  const idOpciones = useId()
  const nombre = nombreDe(p)
  const whs = esModoHcpWhs(c.hcpCalcMode)
  const nueveQueJuega = aclaracionDelHcpDelJugador(c.torneoHcp.escala, c.hcpCalcMode)
  const aprobado = inscritoAprobado(p.status)
  const admite = torneoAdmiteCambiosDeInscritos(c.tournamentStatus) && aprobado
  // En gross no falta nada: el hándicap no se usa.
  const falta = aprobado && c.esNeto && sinIndiceEnNingunaParte(p, c.hcpCalcMode)
  const textoFalta = `Falta ${presentacionHandicapInscrito(c.hcpCalcMode).enFrase}`
  const conTee = c.courseTees.length > 0
  const estadoDelTee = teeDelInscrito(p, { tournamentTeesGlobal: c.torneoHcp.tees, courseTees: c.courseTees })
  const sinTee = conTee && estadoDelTee.estado === 'sin_tee'
  // WHS: sin índice inscrito juega con el del perfil (se copia al iniciar), así que ese es el que da su HCP.
  const indice = datoDeHandicapDelInscrito(p, c.hcpCalcMode)
  const inscritoHcp = {
    tee_id: p.tee_id ?? null, genero: p.genero ?? null,
    categories: p.categories ? { default_tee_color: p.categories.default_tee_color ?? null, gender: p.categories.gender ?? null } : null,
  }
  const hcp = whs && c.teesCargados && !sinTee ? hcpVisibleDelInscrito(indice, inscritoHcp, c.torneoHcp, c.courseTees, c.catalogo) : null
  const aIndice = whs && admite && c.teesCargados && !sinTee && c.torneoHcp.courses
    ? (h: number) => indiceDesdeHcpVisibleDelInscrito(h, inscritoHcp, c.torneoHcp, c.courseTees, c.catalogo)
    : null
  const error = c.teesErrores.get(p.id)

  const numeroInscrito = admite ? (
    <CeldaHandicapInscrito
      playerId={p.id} nombre={nombre} inscrito={p.handicap_at_registration} editor={c.editor} hcpCalcMode={c.hcpCalcMode} falta={falta}
      respaldo={whs && p.profiles?.indice != null ? formatearIndice(p.profiles.indice) : '—'} plana="normal"
    />
  ) : (
    <span style={{ display: 'inline-flex', minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'flex-end', padding: '0 4px', fontSize: 17, color: 'var(--text-2)', fontVariantNumeric: 'tabular-nums' }}>
      {indice != null ? presentacionHandicapInscrito(c.hcpCalcMode).formatear(indice) : '—'}
    </span>
  )

  return (
    <li role="row" style={{ display: 'grid', gridColumn: '1 / -1', gridTemplateColumns: 'subgrid', alignItems: 'center', padding: whs && nueveQueJuega ? '10px 0 16px' : '10px 0', borderBottom: '1px solid var(--border)', opacity: aprobado ? 1 : 0.7 }}>
      <div role="cell" style={{ minWidth: 0 }}>
        <button
          type="button"
          onClick={() => setAbierta((a) => !a)}
          aria-expanded={abierta}
          aria-controls={abierta ? idOpciones : undefined}
          aria-label={`Opciones de ${nombre}`}
          style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', minHeight: 44, maxWidth: '100%', background: 'transparent', border: 0, padding: 0, cursor: 'pointer', color: 'var(--text)', textAlign: 'left' }}
        >
          <span style={{ display: 'flex', alignItems: 'center', maxWidth: '100%' }}>
            {/* Un nombre real largo se parte en dos líneas antes que cortarse: es como lo reconoce el organizador. */}
            <span style={{ fontSize: 17, overflowWrap: 'anywhere' }}>{nombre}</span>
            {p.status === 'withdrawn' && <span style={{ ...insignia, background: 'rgba(148,168,192,0.15)', color: 'var(--text-2)' }}>WD</span>}
            {p.status === 'disqualified' && <span style={{ ...insignia, background: 'var(--error-bg)', color: 'var(--error-fg)' }}>DQ</span>}
          </span>
          {!p.user_id && <span style={{ fontSize: 14, color: 'var(--text-2)' }}>Invitado</span>}
        </button>
      </div>
      {conTee && <div role="cell"><ChipDelTee p={p} c={c} nombre={nombre} estado={estadoDelTee} /></div>}
      <div role="cell" style={{ justifySelf: 'end' }}>{numeroInscrito}</div>
      {whs && (
        // El nueve del HCP va bajo su casilla, en cursiva (inbox Juanjo 09-dic): «Front 9» o «Back 9», nada a 18. Fuera
        // del flujo: así el HCP queda a la altura del índice (misma línea de números) y no lo empuja hacia arriba.
        <div role="cell" style={{ justifySelf: 'end', position: 'relative' }}>
          <CeldaHcpDelInscrito playerId={p.id} nombre={nombre} inscrito={p.handicap_at_registration} hcp={hcp} aIndice={aIndice} editor={c.editor} falta={falta} escala={nueveQueJuega} plana="fuerte" vacio="—" />
          {nueveQueJuega && <span aria-hidden data-testid="escala-del-hcp" style={{ position: 'absolute', top: '100%', right: 4, marginTop: -8, fontSize: 13, lineHeight: '16px', fontStyle: 'italic', color: 'var(--text-2)', whiteSpace: 'nowrap' }}>{nueveQueJuega}</span>}
        </div>
      )}
      {(falta || error) && (
        <div style={{ gridColumn: '1 / -1' }}>
          {falta && (admite ? (
            <button
              type="button"
              aria-label={`${textoFalta} de ${nombre}: escribirlo`}
              onClick={() => c.editor.startEdit(p.id, p.handicap_at_registration)}
              style={{ minHeight: 44, padding: 0, background: 'transparent', border: 0, color: 'var(--status-warn-fg)', fontSize: 15, fontWeight: 600, textDecoration: 'underline', textUnderlineOffset: '4px', cursor: 'pointer' }}
            >
              {textoFalta}
            </button>
          ) : (
            <div style={{ color: 'var(--status-warn-fg)', fontSize: 15, marginTop: 4 }}>{textoFalta}</div>
          ))}
          {error && <div role="alert" style={{ color: 'var(--error-fg)', fontSize: 13, marginTop: 4 }}>No se guardó el tee: {error}</div>}
        </div>
      )}
      {abierta && <div id={idOpciones} style={{ gridColumn: '1 / -1' }}><OpcionesDeLaFila p={p} c={c} nombre={nombre} /></div>}
    </li>
  )
}
