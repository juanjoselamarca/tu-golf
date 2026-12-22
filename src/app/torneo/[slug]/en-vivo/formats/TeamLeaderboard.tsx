'use client'

// src/app/torneo/[slug]/en-vivo/formats/TeamLeaderboard.tsx
// Tabla de equipos para best_ball, scramble y foursome (diseño v26 · 11, Padre-Hijo del LB Open):
// POS · PAREJA/EQUIPO · NETO · GROSS · THRU. En un torneo neto la columna principal dice NETO y al lado va el bruto;
// en la vista bruta (sin sesión en un torneo neto que no publica el neto) la principal es GROSS y no hay neto.
// Con `presentacion` (Padre-Hijo en vivo, `PadreHijoEnVivo`): POS · PAREJA · GROSS · NETO · THRU · GWI, con la fila
// marcada y las filas que se deslizan.
// Tocar un equipo abre su tarjeta: integrantes, handicap del equipo (solo con el neto) y el hoyo a hoyo bruto.

import { nombreConApellidoSinPartir } from '@/lib/nombre-corto'
import { Fragment, useRef, useState } from 'react'
import type { LiveTeam } from '../types'
import { formatVsPar, formatThru, vsParColor, vsParColorDelEvento } from './golf-format'
import { horaDeSalidaEnChile } from '@/lib/fecha-chile'
import { esPrimerLugar } from '@/golf/core/posiciones'
import { textoDelDesempate } from '@/golf/core/countback'
import { hasPlayData } from '@/golf/leaderboard/board-rules'
import { etiquetaDeMitad } from '@/golf/core/hoyos-jugados'
import { formatLabel } from '@/golf/core/rules'
import ScoreSymbol from '@/components/ScoreSymbol'
import { formatearHandicap } from '@/golf/handicap-index-range'
import { posicionesDeEquipos, type PosicionesPorId } from '../posiciones-en-vivo'
import type { PresentacionDelPadreHijo } from '@/hooks/en-vivo/useTransicionesDelPadreHijo'
import { useDeslizarFilas } from '@/hooks/en-vivo/useDeslizarFilas'
import { GwiDeLaPareja } from './GwiDeLaPareja'
import { FollowTournamentButton } from '@/components/torneo/FollowTournamentButton'

export interface TeamLeaderboardProps {
  teams: LiveTeam[]
  /** Hoyos de la ronda: sin esto un equipo que terminó 9 hoyos mostraba "9" en vez de "F". */
  holeCount: number
  /** Posiciones dentro de la competencia, por id (ver IndividualLeaderboard). Sin esto, sobre `teams`. */
  posiciones?: PosicionesPorId
  /** Formato del torneo, para la tarjeta del equipo («Scramble · HCP 4 · neto −4»). */
  formato?: string | null
  /**
   * El torneo es parte de un evento de dos formatos (LB Open, diseño v26 · 11): el neto va en verde / ámbar
   * (`vsParColorDelEvento`). Fuera de un evento, el color de siempre (`vsParColor`).
   */
  delEvento?: boolean
  /**
   * Transiciones del Padre-Hijo en el en vivo (diseño cerrado 10-dic, SPEC §1): columna GWI, pareja marcada y filas
   * que se deslizan. Solo presentación: las posiciones y los netos salen siempre de `teams`/`posiciones`. Sin esto
   * (ficha, scorer, otros formatos), la tabla de siempre.
   */
  presentacion?: PresentacionDelPadreHijo
  /** The tournament's slug while its teams can be followed (`canFollowNow`): the open card offers to follow its team. */
  followSlug?: string
}

const EMPTY = '—'
const SANS = "var(--font-dm-sans, 'DM Sans', sans-serif)"

/**
 * Hay en la tabla dos equipos con el mismo score a la vista y posiciones distintas (los separó el countback del
 * motor): ahí, y solo ahí, la tabla dice cómo se desempata. Compara lo que se ve (`formatVsPar`), no un número interno.
 */
export function hayEmpateSeparado(teams: readonly LiveTeam[], posiciones: PosicionesPorId): boolean {
  const posPorScore = new Map<string, string>()
  for (const t of teams) {
    const pos = posiciones.get(t.id)
    if (!pos || !hasPlayData({ holesPlayed: t.thru })) continue
    const score = formatVsPar(t.vs_par)
    const otra = posPorScore.get(score)
    if (otra != null && otra !== pos) return true
    posPorScore.set(score, pos)
  }
  return false
}

/**
 * El nombre de la pareja con el alto de su versión en 700: una copia invisible en 700 ocupa la misma celda de la
 * grilla, así al marcar la fila (600 → 700) el nombre no cambia de cuántas líneas usa y la fila no salta. Nunca se
 * recorta: si no cabe, baja de línea igual en las dos versiones.
 */
function NombreSinSalto({ nombre, pesado }: { nombre: string; pesado: boolean }) {
  // `anywhere`: si una palabra no cabe ni en el ancho que deja el resto de la tabla, se parte antes que salirse.
  const capa: React.CSSProperties = { gridArea: '1 / 1', overflowWrap: 'anywhere' }
  // El «·» entre los dos nombres va pegado al primero (espacio duro): no queda solo al inicio de una línea, salvo a ~320 px, donde una palabra que no cabe se parte igual (overflow-wrap: anywhere).
  // El apellido y su cola de cada integrante tampoco se parten (`nombreConApellidoSinPartir`): ni «Jugador / 11».
  const texto = nombreConApellidoSinPartir(nombre).replace(/ · /g, '\u00a0· ')
  return (
    <span style={{ display: 'inline-grid' }}>
      <span aria-hidden style={{ ...capa, fontWeight: 700, visibility: 'hidden' }}>{texto}</span>
      <span style={{ ...capa, fontWeight: pesado ? 700 : 600 }}>{texto}</span>
    </span>
  )
}

/** «Pareja» si todos los equipos son de dos (Padre-Hijo); si no, «Equipo». */
function rotuloDelEquipo(teams: LiveTeam[]): 'Pareja' | 'Equipo' {
  return teams.length > 0 && teams.every((t) => t.players?.length === 2) ? 'Pareja' : 'Equipo'
}

export default function TeamLeaderboard({ teams, holeCount, posiciones, formato, delEvento = false, presentacion, followSlug }: TeamLeaderboardProps) {
  // El orden lo decide el motor (`rankTeamsWithCountback`): vs par, más hoyos
  // arriba entre empatados, countback cuando el grupo terminó y sin hoyos al final.
  // Re-ordenar acá por vs par perdía el countback y contradecía al podio.
  const sorted = teams
  // Empates estilo golf con la clave del motor (T2, T2, 4); sin hoyos, sin posición. Un empate que el countback
  // separó (equipos que terminaron) no lleva T: es la misma clave del motor.
  const positions = posiciones ?? posicionesDeEquipos(sorted)
  const [abierto, setAbierto] = useState<string | null>(null)
  const cuerpo = useRef<HTMLTableSectionElement>(null)
  // Sin `presentacion` (ficha, scorer, ronda libre, otros formatos) no se mide nada.
  useDeslizarFilas(cuerpo, presentacion?.version ?? 0, !!presentacion?.deslizar, !!presentacion)

  if (sorted.length === 0) {
    return (
      <div style={{ padding: '32px 16px', textAlign: 'center', color: 'var(--text-3)', fontFamily: SANS, fontSize: '14px' }}>
        Aún no hay equipos con scores.
      </div>
    )
  }

  const neto = sorted.some((t) => t.modo === 'neto')
  // Con todas las parejas terminadas no hay GWI (null): la columna desaparece.
  const gwi = presentacion?.gwi ?? null
  const conGross = neto && sorted.some((t) => t.gross_vs_par !== undefined)
  // Padre-Hijo en vivo (decisión de Juanjo, 10-dic): Pos · Pareja · Gross · Neto · Thru · GWI. Las demás tablas
  // de equipos siguen con el neto antes del bruto.
  const grossPrimero = conGross && !!presentacion
  const principal = neto ? 'Neto' : sorted.some((t) => t.modo === 'gross') ? 'Gross' : 'Score'
  const columnas = (conGross ? 5 : 4) + (gwi ? 1 : 0)

  // Con GWI son seis columnas: en pantallas angostas (`.tabla-gwi` en globals.css) los márgenes se achican y el
  // chevron se va, para que el nombre de la pareja no se parta letra a letra ni la tabla se salga de la tarjeta.
  // Sin `.tabla-gwi` las variables valen lo de siempre.
  const th: React.CSSProperties = {
    // DM Sans 13/500 en tipo oración (DESIGN.md §4): a 13 px es más angosta que la mono de 12 en mayúsculas que había,
    // así que la columna de la pareja no pierde ancho. Medido en el rescate de #1103 en la tabla sin GWI: ningún nombre se
    // parte a 320 px. Con GWI (seis columnas) una palabra larga todavía se parte a 320 px, como ya pasaba (ver `.tabla-gwi`).
    padding: '10px var(--tl-x, 4px)', fontSize: '13px', fontWeight: 500, color: 'var(--text-2)', whiteSpace: 'nowrap',
  }
  const td: React.CSSProperties = { padding: '0 var(--tl-x, 4px)', height: '56px', borderBottom: '1px solid var(--border-md)' }
  const num: React.CSSProperties = { ...td, textAlign: 'center', fontVariantNumeric: 'tabular-nums' }

  return (
    <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-md)', borderRadius: '16px', overflow: 'hidden' }}>
      <table className={gwi ? 'tabla-gwi' : undefined} style={{ width: '100%', borderCollapse: 'collapse', fontFamily: SANS, color: 'var(--text)', tableLayout: 'auto' }}>
        <thead style={{ borderBottom: '1px solid var(--border-md)' }}>
          <tr>
            <th style={{ ...th, textAlign: 'left', paddingLeft: 'var(--tl-borde, 12px)', width: '38px' }}>Pos</th>
            {/* El ancho de Pos/Neto/Gross/Thru/GWI lo fija su encabezado (nowrap): por eso va en tipo oración y con 4 px de padding, para dejarle el máximo al nombre del equipo, que baja de línea si no cabe (nunca se recorta). */}
            <th style={{ ...th, textAlign: 'left', width: '100%' }}>{rotuloDelEquipo(sorted)}</th>
            {grossPrimero && <th style={{ ...th, textAlign: 'center', width: '44px' }}>Gross</th>}
            <th style={{ ...th, textAlign: 'center', width: '48px' }}>{principal}</th>
            {conGross && !grossPrimero && <th style={{ ...th, textAlign: 'center', width: '44px' }}>Gross</th>}
            <th style={{ ...th, textAlign: 'right', paddingRight: gwi ? '4px' : '12px', width: gwi ? '40px' : '48px' }}>Thru</th>
            {gwi && <th style={{ ...th, textAlign: 'right', paddingLeft: 'var(--tl-gwi-izq, 12px)', paddingRight: 'var(--tl-borde, 12px)', width: '60px' }}>GWI</th>}
          </tr>
        </thead>
        <tbody ref={cuerpo}>
          {sorted.map((t) => {
            const posicion = positions.get(t.id) ?? null
            // Sin hoyos jugados no hay score: «0 · E» parecía un equipo jugando a par (LB-15).
            const sinHoyos = !hasPlayData({ holesPlayed: t.thru })
            // Antes de su primer hoyo, Thru dice a qué hora sale la pareja (como el leaderboard del PGA Tour).
            const horaDeSalida = sinHoyos ? horaDeSalidaEnChile(t.salida) : null
            const isLeader = esPrimerLugar(posicion)
            const estaAbierto = abierto === t.id
            const alternar = () => setAbierto(estaAbierto ? null : t.id)
            // La pareja que sube y jugó un hoyo más: fila dorada y neto enmarcado 5 s, nombre en 700.
            const marcada = presentacion?.marcadas.has(t.id) ?? false
            const fx = marcada ? 'ev-fila' : undefined
            const valorGwi = gwi?.[t.id]
            const celdaGross = (
              <td className={fx} style={{ ...num, fontSize: '15px', color: marcada ? 'var(--text)' : 'var(--text-2)' }}>
                {sinHoyos || t.gross_vs_par === undefined ? EMPTY : formatVsPar(t.gross_vs_par)}
              </td>
            )
            return (
              <Fragment key={t.id}>
                <tr
                  data-fila={t.id}
                  data-marcada={marcada || undefined}
                  onClick={alternar}
                  style={{ cursor: 'pointer', background: isLeader ? 'var(--leader-row-bg)' : undefined, ...(presentacion ? { position: 'relative', zIndex: marcada ? 2 : 1 } : null) }}
                >
                  {/* Fila marcada (fondo dorado): Pos y Thru en `--text` para el contraste sobre el oro compositado. */}
                  <td className={fx} style={{ ...td, paddingLeft: 'var(--tl-borde, 12px)', fontSize: '16px', fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: marcada ? 'var(--text)' : isLeader ? 'var(--brand-on-bg)' : 'var(--text-2)' }}>
                    {posicion ?? EMPTY}
                  </td>
                  <td className={fx} style={td}>
                    <button
                      type="button"
                      aria-expanded={estaAbierto}
                      onClick={(e) => { e.stopPropagation(); alternar() }}
                      className="focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
                      style={{
                        appearance: 'none', background: 'transparent', border: 0, padding: 0, margin: 0, color: 'inherit', font: 'inherit',
                        minHeight: '44px', display: 'inline-flex', alignItems: 'center', gap: '4px', textAlign: 'left', cursor: 'pointer',
                        fontSize: 'var(--tl-nombre, 16px)', fontWeight: 500,
                      }}
                    >
                      {/* El nombre del equipo (baja de línea si no cabe); sus integrantes van en la tarjeta al tocarlo (diseño v26 · 11). */}
                      {presentacion
                        ? <NombreSinSalto nombre={t.name} pesado={isLeader || marcada} />
                        : <span style={{ fontWeight: isLeader || marcada ? 700 : 600 }}>{nombreConApellidoSinPartir(t.name)}</span>}
                      <svg aria-hidden className="tabla-gwi-chevron" width="12" height="12" viewBox="0 0 12 12" style={{ flex: 'none', color: 'var(--text-3)', transform: estaAbierto ? 'rotate(180deg)' : undefined }}>
                        <path d="M2 4h8L6 9z" fill="currentColor" />
                      </svg>
                    </button>
                  </td>
                  {grossPrimero && celdaGross}
                  <td className={fx} style={{ ...num, fontSize: '17px', fontWeight: 700, color: sinHoyos ? 'var(--text-3)' : neto && delEvento ? vsParColorDelEvento(t.vs_par) : vsParColor(t.vs_par) }}>
                    {presentacion
                      ? <span className={marcada ? 'ev-num' : undefined} style={{ display: 'inline-block', padding: '2px 6px', borderRadius: '8px' }}>{sinHoyos ? EMPTY : formatVsPar(t.vs_par)}</span>
                      : sinHoyos ? EMPTY : formatVsPar(t.vs_par)}
                  </td>
                  {conGross && !grossPrimero && celdaGross}
                  <td className={fx} style={{ ...num, textAlign: 'right', paddingRight: gwi ? '4px' : '12px', fontSize: '15px', color: marcada ? 'var(--text)' : 'var(--text-2)' }}>
                    {horaDeSalida
                      ? <><span aria-hidden style={{ fontSize: '13px', whiteSpace: 'nowrap' }}>{horaDeSalida}</span><span className="sr-only">Sale a las {horaDeSalida}</span></>
                      : formatThru(t.thru, holeCount)}
                  </td>
                  {gwi && (
                    <td className={fx} style={{ ...td, textAlign: 'right', paddingLeft: 'var(--tl-gwi-izq, 12px)', paddingRight: 'var(--tl-borde, 12px)', whiteSpace: 'nowrap' }}>
                      {valorGwi == null ? EMPTY : (
                        <GwiDeLaPareja
                          valor={valorGwi}
                          desde={presentacion?.gwiAnterior?.[t.id] ?? null}
                          sentido={presentacion?.flechas[t.id] ?? 0}
                          animar={!!presentacion?.cifrasCorren}
                          version={presentacion?.version ?? 0}
                        />
                      )}
                    </td>
                  )}
                </tr>
                {estaAbierto && (
                  <tr data-fila={`${t.id}:tarjeta`}>
                    <td colSpan={columnas} style={{ padding: 0, borderBottom: '1px solid var(--border-md)' }}>
                      <TarjetaDelEquipo team={t} formato={formato} sinHoyos={sinHoyos} followSlug={followSlug} rotulo={rotuloDelEquipo(sorted)} />
                    </td>
                  </tr>
                )}
              </Fragment>
            )
          })}
        </tbody>
      </table>
      {hayEmpateSeparado(sorted, positions) && (
        <p style={{ margin: 0, padding: '10px 14px 12px', fontFamily: SANS, fontSize: '13px', lineHeight: 1.4, color: 'var(--text-2)' }}>
          {textoDelDesempate(holeCount, principal === 'Score' ? null : principal.toLowerCase())}
        </p>
      )}
    </div>
  )
}

/** Tarjeta del equipo abierta en su lugar: quiénes son, su handicap y su neto, el bruto y el hoyo a hoyo. */
const FOLLOW_LABEL = { Pareja: 'Seguir a la pareja', Equipo: 'Seguir al equipo' } as const

function TarjetaDelEquipo({ team: t, formato, sinHoyos, followSlug, rotulo }: {
  team: LiveTeam
  formato?: string | null
  sinHoyos: boolean
  followSlug?: string
  rotulo: 'Pareja' | 'Equipo'
}) {
  const integrantes = (t.players ?? []).map((p) => p.name).join(' · ')
  const linea = [
    formato ? formatLabel(formato) : null,
    // Sin número guardado: «HCP —» (falta), nunca «HCP 0».
    t.hcp_equipo === undefined ? null : `HCP ${t.hcp_equipo === null ? '—' : formatearHandicap(t.hcp_equipo)}`,
    t.modo === 'neto' && !sinHoyos ? `neto ${formatVsPar(t.vs_par)}` : null,
  ].filter(Boolean).join(' · ')
  const bruto = t.gross_total ?? (t.modo === 'gross' ? t.team_total : undefined)
  const brutoVsPar = t.gross_vs_par ?? (t.modo === 'gross' ? t.vs_par : undefined)
  // Mitades de 9 (OUT 1-9, IN 10-18): 18 columnas no caben en un celular.
  const hoyos = [...(t.hoyos ?? [])].sort((a, b) => a.numero - b.numero)
  const mitades = hoyos.length > 9 ? [hoyos.filter((h) => h.numero <= 9), hoyos.filter((h) => h.numero >= 10)] : [hoyos]

  return (
    <div data-testid="tarjeta-del-equipo" style={{ background: 'var(--bg-surface)' }}>
      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: '12px', padding: '12px 14px 8px' }}>
        <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
          {integrantes && <span style={{ fontSize: '15px', fontWeight: 600, overflowWrap: 'anywhere' }}>{integrantes}</span>}
          {linea && <span style={{ fontSize: '13px', color: 'var(--brand-on-bg)' }}>{linea}</span>}
        </div>
        {!sinHoyos && bruto !== undefined && (
          <span style={{ fontSize: '26px', fontWeight: 700, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }} aria-label={`${bruto} golpes`}>
            {bruto}
            {brutoVsPar !== undefined && <span style={{ fontSize: '13px', fontWeight: 500, color: 'var(--text-2)', marginLeft: '4px' }}>{formatVsPar(brutoVsPar)}</span>}
          </span>
        )}
      </div>
      {followSlug && t.follow_group_id && (
        <div className="flex empty:hidden" style={{ padding: '0 14px 10px' }}>
          <FollowTournamentButton follow={{ slug: followSlug, groupId: t.follow_group_id }} label={FOLLOW_LABEL[rotulo]} />
        </div>
      )}
      {mitades.filter((m) => m.length > 0).map((mitad) => {
        const jugados = mitad.filter((h) => h.gross != null)
        const total = jugados.reduce((s, h) => s + (h.gross ?? 0), 0)
        const celda: React.CSSProperties = { flex: 1, minWidth: 0, textAlign: 'center', fontSize: '14px', fontVariantNumeric: 'tabular-nums' }
        const totalCelda: React.CSSProperties = { ...celda, fontWeight: 700, background: 'var(--surface-soft)' }
        return (
          <div key={mitad[0].numero} role="group" aria-label={`Hoyos ${mitad[0].numero} a ${mitad[mitad.length - 1].numero}`}>
            <div style={{ display: 'flex', background: 'var(--surface-soft)', padding: '4px 0', color: 'var(--text-2)', fontWeight: 600 }}>
              {mitad.map((h) => <span key={h.numero} style={celda}>{h.numero}</span>)}
              <span style={totalCelda}>{etiquetaDeMitad(mitad.map((h) => h.numero))}</span>
            </div>
            <div style={{ display: 'flex', background: 'var(--surface-soft)', padding: '2px 0 4px', color: 'var(--text-2)' }}>
              {mitad.map((h) => <span key={h.numero} style={celda}>{h.par}</span>)}
              <span style={totalCelda}>{mitad.reduce((s, h) => s + h.par, 0)}</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', padding: '6px 0' }}>
              {mitad.map((h) => (
                <span key={h.numero} style={{ ...celda, display: 'flex', justifyContent: 'center' }}>
                  {h.gross == null
                    ? <span style={{ color: 'var(--text-3)' }}>–</span>
                    : <ScoreSymbol score={h.gross} par={h.par} size="sm" theme="auto" />}
                </span>
              ))}
              <span style={{ ...celda, fontWeight: 700, fontSize: '16px' }}>{jugados.length > 0 ? total : '–'}</span>
            </div>
          </div>
        )
      })}
    </div>
  )
}
