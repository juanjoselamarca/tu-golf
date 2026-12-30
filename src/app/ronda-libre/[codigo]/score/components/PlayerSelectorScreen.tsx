'use client'

import { generarOrdenHoyos } from '@/lib/ronda/helpers'
import { HcpCelda } from '../../components/HcpCelda'
import { hoyoParaRetomar } from '@/golf/core/hoyos-jugados'
import { esJuegoConPlata } from '@/golf/formats/juegos-con-plata'
import type { FormatoJuego, Jugador, ModoJuego } from '@/types/ronda'
import { SIN_INDICE, type HcpAMostrar } from '@/lib/data/ronda-libre-live-api'

interface PlayerSelectorScreenProps {
  jugadores: Jugador[]
  /** HCP a mostrar (course handicap COMPLETO, 18h); `null` = sin índice, no se muestra. */
  hcpAMostrar: HcpAMostrar
  /** Timba libre no muestra el HCP: `/hcp` y `/live` no lo entregan para `personalizado` (spec, "Para el PR C"). */
  formatoJuego: FormatoJuego
  /** En gross, quien no tiene índice no lleva nada en el lugar del HCP. */
  modoJuego: ModoJuego
  scores: Record<string, Record<number, number>>
  hoyoInicio: number
  holes: number
  onSelect: (jugadorId: string, firstEmptyHole: number) => void
}

export function PlayerSelectorScreen({ jugadores, hcpAMostrar, formatoJuego, modoJuego, scores, hoyoInicio, holes, onSelect }: PlayerSelectorScreenProps) {
  const sinHcp = esJuegoConPlata(formatoJuego)
  const muestraHcp = (id: string) => {
    const hcp = hcpAMostrar(id)
    return !sinHcp && hcp != null && (hcp !== SIN_INDICE || modoJuego === 'neto')
  }
  return (
    <div style={{ minHeight: '100dvh', background: 'var(--bg-surface)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '24px' }}>
      <h1 style={{ fontFamily: '"Playfair Display", serif', fontSize: '22px', fontWeight: 700, color: 'var(--text)', marginBottom: '8px' }}>
        ¿Quién eres?
      </h1>
      <p style={{ fontSize: '14px', color: 'var(--text-2)', marginBottom: '24px' }}>
        Selecciona tu nombre para marcar tu score
      </p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', width: '100%', maxWidth: '360px' }}>
        {jugadores.map(j => (
          <button key={j.id} onClick={() => {
            // Primer hoyo sin anotar de este jugador; con la tarjeta llena, el último (ahí está Finalizar).
            const ex = scores[j.id] ?? {}
            onSelect(j.id, hoyoParaRetomar(generarOrdenHoyos(hoyoInicio, holes), h => ex[h] != null))
          }} style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            padding: '16px 20px', background: 'var(--bg-surface)', border: '1px solid var(--border)',
            borderRadius: '12px', cursor: 'pointer', width: '100%', textAlign: 'left',
          }}>
            <div>
              <div style={{ fontSize: '16px', fontWeight: 600, color: 'var(--text)' }}>{j.nombre}</div>
              {/* Sin entrada en el HCP a mostrar (jugador sin índice, #511): no se inventa un 0. */}
              {muestraHcp(j.id) && (
                <div style={{ fontSize: '13px', color: 'var(--text-3)' }}>HCP <HcpCelda hcp={hcpAMostrar(j.id)} /></div>
              )}
            </div>
            <span style={{ color: 'var(--brand-on-bg)', fontSize: '20px' }}>{'→'}</span>
          </button>
        ))}
      </div>
    </div>
  )
}
