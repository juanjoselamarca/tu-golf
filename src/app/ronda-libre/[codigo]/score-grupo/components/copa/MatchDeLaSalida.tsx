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

/**
 * Cómo se llama el match en su tarjeta y en su botón: «Match 3» si el grupo trae número; si no, el nombre del grupo
 * («Capitanes»), nunca la posición en la salida (el Leaderboard de la copa lo llama igual). Sin grupo: «Match».
 * El botón: «Finalizar match 3», o «Finalizar match» si el grupo no trae número.
 */
export function tituloDelMatch(grupo: string | null | undefined): { titulo: string; finalizar: string } {
  const nombre = grupo?.trim()
  const n = nombre?.match(/\d+/)?.[0]
  if (n) return { titulo: `Match ${Number(n)}`, finalizar: `Finalizar match ${Number(n)}` }
  // «Finalizar Capitanes» no se entiende: el botón va al pie de SU tarjeta, que ya dice cuál es.
  if (nombre) return { titulo: nombre, finalizar: 'Finalizar match' }
  return { titulo: 'Match', finalizar: 'Finalizar match' }
}

/** Qué dice la tarjeta que ya no se anota en esta pantalla, según por qué se cerró. */
function avisoDeCerrada(motivo: TarjetaCerrada['motivo'] | null, codigo: string, destino: string | null) {
  if (motivo === 'redirigir' || motivo === 'equipo') {
    return { estado: 'En otro teléfono', texto: 'Ahora la anota otro teléfono.', link: { href: `/ronda-libre/${codigo}/score-grupo?clasico=1`, texto: 'Ver la tarjeta →' } }
  }
  if (motivo === 'borrada' || motivo === 'descartada') return { estado: 'Sin tarjeta', texto: 'Esta tarjeta ya no existe.', link: null }
  // Cierre (aquí o en otro teléfono) o ronda cerrada.
  return { estado: null, texto: 'Match finalizado.', link: destino ? { href: destino, texto: 'Ver en la copa →' } : null }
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
export function MatchDeLaSalida({ motor, grupo, detalle, cerrada, alTocar, theme }: {
  motor: MotorDeTarjeta
  /** Nombre del grupo («Match 3», «Capitanes»): `tituloDelMatch`. */
  grupo: string | null
  /** Par / SI propios del match cuando difieren en la salida (LB-22). */
  detalle?: string
  cerrada: TarjetaCerrada | null
  /** Antes de cada toque: marca la interacción de TODOS los motores (ninguno salta de hoyo solo). */
  alTocar: () => void
  theme: ScorerTheme
}) {
  const m = motor
  const { estado } = estadoDeLaTarjeta(m)
  const { titulo, finalizar } = tituloDelMatch(grupo)

  if (m.loadError) {
    return (
      <TarjetaDeMatch titulo={titulo} estado={{ texto: 'Sin cargar', lado: null }} theme={theme}>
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
    const aviso = avisoDeCerrada(cerrada?.motivo ?? null, m.codigo, cerrada?.destino ?? null)
    const cabecera = aviso.estado ? { texto: aviso.estado, lado: null } : m.matchResult?.isFinished ? estado : { texto: 'Finalizado', lado: null }
    return (
      <TarjetaDeMatch titulo={titulo} estado={cabecera} theme={theme}>
        <div>
          <p style={AVISO}>{aviso.texto}</p>
          {aviso.link && <Link href={aviso.link.href} style={LINK}>{aviso.link.texto}</Link>}
        </div>
      </TarjetaDeMatch>
    )
  }
  // Una tarjeta que se sumó a la salida (se la traspasaron a este teléfono) carga en su lugar, sin tapar la pantalla.
  if (m.loading || !m.ronda) {
    return (
      <TarjetaDeMatch titulo={titulo} estado={{ texto: 'Cargando…', lado: null }} theme={theme}>
        <p role="status" style={AVISO}>Cargando la tarjeta…</p>
      </TarjetaDeMatch>
    )
  }
  if (m.tarjeta.estado !== 'anota') {
    return (
      <TarjetaDeMatch titulo={titulo} estado={{ texto: 'En otro teléfono', lado: null }} theme={theme}>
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
          fontSize: '16px', fontWeight: 600, cursor: m.cerrando || m.congelada ? 'wait' : 'pointer', touchAction: 'manipulation', fontFamily: 'inherit',
          opacity: m.cerrando || m.congelada ? 0.7 : 1,
        }}
      >
        {m.cerrando ? 'Finalizando…' : m.repintando ? 'Actualizando…' : finalizar}
      </button>
    </div>
  ) : undefined

  return <TarjetaDelMatchEnJuego motor={m} titulo={titulo} detalle={detalle} pie={pie} alTocar={alTocar} theme={theme} />
}

/**
 * La tarjeta de un match que se está anotando: cómo va (color del lado, o gris sin lados), los dos jugadores con − / +,
 * sus golpes de ventaja, el hoyo dado y el retiro. La usan la salida de la copa (un match por tarjeta) y el scorer de
 * una ronda libre match play (PR-4). Todo va al `motor` de la tarjeta.
 */
export function TarjetaDelMatchEnJuego({ motor: m, titulo = 'Match', detalle, pie, alTocar, theme }: {
  motor: MotorDeTarjeta
  titulo?: string
  detalle?: string
  pie?: ReactNode
  alTocar: () => void
  theme: ScorerTheme
}) {
  const { delMatch, estado } = estadoDeLaTarjeta(m)
  const hoyo = m.currentHole
  return (
    <TarjetaDeMatch titulo={titulo} estado={estado} detalle={detalle} theme={theme} pie={pie} actualizando={m.repintando}>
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
            bloqueada={m.congelada}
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
