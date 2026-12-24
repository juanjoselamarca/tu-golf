'use client'

import type { ReactNode } from 'react'
import Link from 'next/link'
import type { ScorerTheme } from '@/components/ronda/scorer-theme'
import type { TipoDeSalida } from '@/lib/torneo/pantalla-de-la-salida'
import type { MotorDeTarjeta } from '../../hooks/useMotorDeTarjeta'
import type { TarjetaCerrada } from '../../hooks/useCoordinacionDeLaSalida'
import { TarjetaDeMatch } from '../copa/TarjetaDeMatch'
import { TarjetaDelMatchEnJuego, estadoDeLaTarjeta, tituloDelMatch } from '../copa/MatchDeLaSalida'
import { ParejasEnJuego } from './ParejasEnJuego'
import { ResultadoDeLaCerrada } from './ResultadoDeLaCerrada'

/**
 * Cómo se llama la tarjeta de una pareja y su botón: por sus equipos («P1 Lamarca»), o por el grupo mientras no
 * cargan. «Finalizar P1 Lamarca»: el botón va al pie de SU tarjeta, pero con dos en pantalla tiene que decir cuál.
 */
export function tituloDeLaPareja(grupo: string | null | undefined, equipos: ReadonlyArray<{ nombre: string }>): { titulo: string; finalizar: string } {
  const nombres = equipos.map(e => e.nombre.trim()).filter(Boolean)
  const titulo = nombres.length > 0 ? nombres.join(' · ') : grupo?.trim() || 'Pareja'
  return { titulo, finalizar: `Finalizar ${titulo}` }
}

/** Qué dice la tarjeta que ya no se anota en esta pantalla, según por qué se cerró. */
function avisoDeCerrada(tipo: TipoDeSalida, motivo: TarjetaCerrada['motivo'] | null, codigo: string, destino: string | null) {
  if (motivo === 'redirigir' || motivo === 'equipo') {
    return { estado: 'En otro teléfono', texto: 'Ahora la anota otro teléfono.', link: { href: `/ronda-libre/${codigo}/score-grupo?clasico=1`, texto: 'Ver la tarjeta →' } }
  }
  if (motivo === 'borrada' || motivo === 'descartada') return { estado: 'Sin tarjeta', texto: 'Esta tarjeta ya no existe.', link: null }
  // Cierre (aquí o en otro teléfono) o ronda cerrada.
  if (tipo === 'parejas') {
    return { estado: 'Finalizada', texto: 'Tarjeta finalizada.', link: { href: destino ?? `/ronda-libre/${codigo}?finished=true`, texto: 'Ver la tarjeta →' } }
  }
  return { estado: null, texto: 'Match finalizado.', link: destino ? { href: destino, texto: 'Ver en la copa →' } : null }
}

const AVISO = { margin: 0, padding: '12px 0', fontSize: '15px', color: 'var(--text-2)', lineHeight: 1.4 } as const
const LINK = { display: 'inline-flex', alignItems: 'center', minHeight: '44px', fontSize: '15px', fontWeight: 600, color: 'var(--brand-on-bg)' } as const

/**
 * Una tarjeta de la pantalla de la salida: la de UN motor. Todo lo que toca va a SU motor (sus golpes, su cola, su
 * hoyo dado, su retiro, su Finalizar): un golpe de la segunda tarjeta nunca entra a la cola de la primera.
 * `cerrada`: la tarjeta ya no se anota acá (finalizada aquí o en otro lado): queda finalizada, sin navegar.
 * `copa`: un match (pantalla 9); `parejas`: las parejas del scramble (diseño v26, ScorerPH).
 */
export function TarjetaDeLaSalida({ tipo, motor, grupo, detalle, cerrada, quedanAbiertas, alTocar, theme }: {
  tipo: TipoDeSalida
  motor: MotorDeTarjeta
  /** Nombre del grupo («Match 3», «Capitanes», «Pareja P1»). */
  grupo: string | null
  /** Par / SI propios de la tarjeta cuando difieren en la salida (LB-22). */
  detalle?: string
  cerrada: TarjetaCerrada | null
  /** Queda otra tarjeta de la salida anotándose en esta pantalla: una cerrada no ofrece salir (desmontaría el motor de la otra a mitad de hoyo). */
  quedanAbiertas: boolean
  /** Antes de cada toque: marca la interacción de TODOS los motores (ninguno salta de hoyo solo). */
  alTocar: () => void
  theme: ScorerTheme
}) {
  const m = motor
  const { titulo, finalizar } = tipo === 'copa' ? tituloDelMatch(grupo, m.torneo?.esCruceDeLlave === true) : tituloDeLaPareja(grupo, m.teamEquipos)
  const marco = (estado: string, contenido: ReactNode, conLado = false) => (
    <TarjetaDeMatch titulo={titulo} estado={conLado ? estadoDeLaTarjeta(m).estado : { texto: estado, lado: null }} detalle={detalle} theme={theme}>
      {contenido}
    </TarjetaDeMatch>
  )

  if (m.loadError) {
    return marco('Sin cargar', (
      <div>
        <p style={AVISO}>{m.loadError}</p>
        <button type="button" onClick={() => { void m.recargar() }} style={{ ...LINK, background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontFamily: 'inherit' }}>
          Reintentar
        </button>
      </div>
    ))
  }
  if (cerrada || m.rondaCerrada) {
    const aviso = avisoDeCerrada(tipo, cerrada?.motivo ?? null, m.codigo, cerrada?.destino ?? null)
    // Finalizada (no traspasada ni borrada): sigue diciendo cómo terminó (simulación LB 9-dic). El match, en su
    // cabecera (estado del match, como en juego); las parejas, su neto bajo el aviso.
    const finalizada = aviso.estado === 'Finalizada' || aviso.estado === null
    const contenido = (
      <div>
        <p style={AVISO}>{aviso.texto}</p>
        {finalizada && tipo === 'parejas' && <ResultadoDeLaCerrada motor={m} />}
        {aviso.link && !quedanAbiertas && <Link href={aviso.link.href} style={LINK}>{aviso.link.texto}</Link>}
      </div>
    )
    if (aviso.estado) return marco(aviso.estado, contenido)
    // Decidido, la cabecera dice cómo quedó («Junior ganó 3&2»). Cerrado a medias, «Sin terminar» sin color de
    // equipo: la copa no le da el punto a nadie (`sin_terminar`, copa-match-play) y el anotador no puede leer un
    // «1 UP» como ganado (revisión Fable 09-dic). Sin hoyos, «Finalizado».
    if (tipo === 'copa' && m.matchResult?.isFinished) return marco('Finalizado', contenido, true)
    return marco(tipo === 'copa' && m.maxThru > 0 ? 'Sin terminar' : 'Finalizado', contenido)
  }
  // Una tarjeta que se sumó a la salida (se la traspasaron a este teléfono) carga en su lugar, sin tapar la pantalla.
  if (m.loading || !m.ronda) return marco('Cargando…', <p role="status" style={AVISO}>Cargando la tarjeta…</p>)
  if (m.tarjeta.estado !== 'anota') {
    return marco('En otro teléfono', (
      <div>
        <p style={AVISO}>{m.tarjeta.nombre ? `Ahora la anota ${m.tarjeta.nombre}.` : 'Ahora la anota otro teléfono.'}</p>
        {!quedanAbiertas && <Link href={`/ronda-libre/${m.codigo}/score-grupo?clasico=1`} style={LINK}>Ver la tarjeta →</Link>}
      </div>
    ))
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

  if (tipo === 'parejas') return <ParejasEnJuego motor={m} detalle={detalle} pie={pie} alTocar={alTocar} theme={theme} />
  return <TarjetaDelMatchEnJuego motor={m} titulo={titulo} detalle={detalle} pie={pie} alTocar={alTocar} theme={theme} />
}
