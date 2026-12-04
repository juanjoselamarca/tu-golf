'use client'

import type { ReactNode } from 'react'
import Link from 'next/link'
import type { ScorerTheme } from '@/components/ronda/scorer-theme'
import { ladoDelInscrito } from '@/lib/data/tournaments/tarjetas-que-anoto'
import type { MotorDeTarjeta } from '../../hooks/useMotorDeTarjeta'
import type { TarjetaCerrada } from '../../hooks/useCoordinacionDeLaSalida'
import { BotonSeRetiro, FilaDelRetirado } from '../RetiroEnLaTarjeta'
import { TarjetaDeMatch } from './TarjetaDeMatch'
import { FilaDeJugadorDelMatch } from './FilaDeJugadorDelMatch'
import { estadoDelMatchEnElScorer, type JugadorDelMatchEnElScorer } from './estado-del-match'

/** «Match 3» → 3; un nombre sin número («Salida»), la posición en la salida. */
export function numeroDelMatch(grupo: string | null | undefined, posicion: number): number {
  const n = grupo?.match(/\d+/)?.[0]
  return n ? Number(n) : posicion
}

/** Los dos jugadores del match (con su lado) y cómo va, nombrando al que gana el hoyo dado. */
function estadoDeLaTarjeta(m: MotorDeTarjeta) {
  const lados = m.torneo?.lados ?? null
  const delMatch = m.jugadores.slice(0, 2).map((j): JugadorDelMatchEnElScorer & { id: string } => ({
    id: j.id, nombre: j.nombre, lado: ladoDelInscrito(m.torneo, j.id),
  }))
  const ganoDado = delMatch.findIndex(j => m.hoyoDadoDe(j.id)?.estado === 'gano')
  const estado = delMatch.length === 2
    ? estadoDelMatchEnElScorer(m.matchResult, lados, [delMatch[0], delMatch[1]], ganoDado === 0 ? 'a' : ganoDado === 1 ? 'b' : null)
    : { texto: '', lado: null }
  return { delMatch, estado }
}

const AVISO = { margin: 0, padding: '12px 0', fontSize: '15px', color: 'var(--text-2)', lineHeight: 1.4 } as const
const LINK = { display: 'inline-flex', alignItems: 'center', minHeight: '44px', fontSize: '15px', fontWeight: 600, color: 'var(--brand-on-bg)' } as const

/**
 * Un match de la salida de la copa (pantalla 9): la tarjeta de UN motor. Todo lo que toca va a SU motor (sus golpes, su
 * cola, su hoyo dado, su retiro, su Finalizar): un golpe del Match 4 nunca entra a la cola del Match 3.
 * `cerrada`: la tarjeta ya no se anota acá (finalizada aquí o en otro lado): queda «Finalizado», sin navegar.
 */
export function MatchDeLaSalida({ motor, numero, detalle, cerrada, alTocar, theme }: {
  motor: MotorDeTarjeta
  numero: number
  /** Par / SI propios del match cuando difieren en la salida (LB-22). */
  detalle?: string
  cerrada: TarjetaCerrada | null
  /** Antes de cada toque: marca la interacción de TODOS los motores (ninguno salta de hoyo solo). */
  alTocar: () => void
  theme: ScorerTheme
}) {
  const m = motor
  const { estado } = estadoDeLaTarjeta(m)

  if (m.loadError) {
    return (
      <TarjetaDeMatch numero={numero} estado={{ texto: 'Sin cargar', lado: null }} theme={theme}>
        <div>
          <p style={AVISO}>{m.loadError}</p>
          <button type="button" onClick={() => { void m.recargar() }} style={{ ...LINK, background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontFamily: 'inherit' }}>
            Reintentar
          </button>
        </div>
      </TarjetaDeMatch>
    )
  }
  if (cerrada || m.rondaCerrada) {
    const terminado = m.matchResult?.isFinished ? estado : { texto: 'Finalizado', lado: null }
    return (
      <TarjetaDeMatch numero={numero} estado={terminado} theme={theme}>
        <div>
          <p style={AVISO}>Match finalizado.</p>
          {cerrada?.destino && <Link href={cerrada.destino} style={LINK}>Ver en la copa →</Link>}
        </div>
      </TarjetaDeMatch>
    )
  }
  if (m.tarjeta.estado !== 'anota') {
    return (
      <TarjetaDeMatch numero={numero} estado={{ texto: 'En otro teléfono', lado: null }} theme={theme}>
        <div>
          <p style={AVISO}>{m.tarjeta.nombre ? `Ahora la anota ${m.tarjeta.nombre}.` : 'Ahora la anota otro teléfono.'}</p>
          <Link href={`/ronda-libre/${m.codigo}/score-grupo?clasico=1`} style={LINK}>Ver la tarjeta →</Link>
        </div>
      </TarjetaDeMatch>
    )
  }

  const pie = m.canFinalize ? (
    <div style={{ padding: '4px 0 12px' }}>
      <button
        type="button"
        onClick={() => { alTocar(); m.cerrarSiNoFrena(m.finalizeRound) }}
        disabled={m.cerrando || m.congelada}
        style={{
          width: '100%', minHeight: '48px', borderRadius: '12px', border: 'none', background: theme.gold, color: 'var(--brand-dark)',
          fontSize: '16px', fontWeight: 600, cursor: m.cerrando ? 'wait' : 'pointer', touchAction: 'manipulation', fontFamily: 'inherit',
          opacity: m.cerrando || m.congelada ? 0.7 : 1,
        }}
      >
        {m.cerrando ? 'Finalizando…' : `Finalizar match ${numero}`}
      </button>
    </div>
  ) : undefined

  return <TarjetaDelMatchEnJuego motor={m} numero={numero} detalle={detalle} pie={pie} alTocar={alTocar} theme={theme} />
}

/**
 * La tarjeta de un match que se está anotando: cómo va (color del lado, o gris sin lados), los dos jugadores con − / +,
 * sus golpes de ventaja, el hoyo dado y el retiro. La usan la salida de la copa (un match por tarjeta) y el scorer de
 * una ronda libre match play (PR-4). Todo va al `motor` de la tarjeta.
 */
export function TarjetaDelMatchEnJuego({ motor: m, numero, detalle, pie, alTocar, theme }: {
  motor: MotorDeTarjeta
  numero: number | null
  detalle?: string
  pie?: ReactNode
  alTocar: () => void
  theme: ScorerTheme
}) {
  const { delMatch, estado } = estadoDeLaTarjeta(m)
  const hoyo = m.currentHole
  return (
    <TarjetaDeMatch numero={numero} estado={estado} detalle={detalle} theme={theme} pie={pie}>
      {delMatch.map(j => {
        const desde = m.retiro.retiradoEn(j.id, hoyo)
        if (m.retiro.deTorneo && desde != null) {
          return (
            <FilaDelRetirado key={j.id} nombre={j.nombre} desde={desde} deTorneo descalificado={m.retiro.descalificado(j.id)}
              onDeshacer={() => m.retiro.deshacer(j.id)} ocupado={m.retiro.enCurso || m.cerrando} />
          )
        }
        const dado = m.hoyoDadoDe(j.id)
        return (
          <FilaDeJugadorDelMatch
            key={j.id}
            jugador={j}
            golpes={m.scores[j.id]?.[hoyo]}
            par={m.par}
            golpesQueRecibe={m.strokesEnHoyo(j.id, hoyo)}
            sinValorPorDefecto={m.paso.sinValorPorDefecto}
            noSeJuega={m.paso.noSeJuega(j.id)}
            faltaGolpe={m.paso.faltaGolpe(j.id)}
            pending={m.pendingScoreConfirm?.jugadorId === j.id && m.pendingScoreConfirm?.hole === hoyo}
            hoyoDado={dado ? { ...dado, onTocar: () => { alTocar(); dado.onTocar() } } : undefined}
            onChange={(delta) => { alTocar(); m.anotar(j.id, delta) }}
            theme={theme}
            accion={m.retiro.deTorneo && !m.cerrando && !m.congelada && m.retiro.ofrece(j.id) ? (
              <BotonSeRetiro etiqueta="Se retiró" nombre={j.nombre} disabled={m.retiro.enCurso}
                onClick={() => { alTocar(); m.retiro.pedir(j.id) }} />
            ) : undefined}
          />
        )
      })}
    </TarjetaDeMatch>
  )
}
