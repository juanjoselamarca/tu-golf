'use client'

// components/TarjetasPorFinalizar.tsx
//
// Paso «Cierre» con el torneo en juego: qué tarjetas siguen abiertas. «Cerrar torneo» aparece recién cuando se
// finalizan todas (`ultimaRondaCerrada`); sin esta lista el organizador no sabía cuál faltaba (simulación LB Open
// 08-dic). Cada una se finaliza desde «En juego» (fila «Falta finalizar» → «Finalizar»). Abierta = `tarjetaEnCurso`,
// el mismo predicado del panel de scoring.

import { textoDeQuienAnota } from '@/golf/torneo/quien-anota'
import { tarjetaEnCurso } from '@/lib/data/tournaments/tarjetas-de-grupo'
import { useTarjetasDeGrupo } from '../../scoring/hooks/useTarjetasDeGrupo'
import { PasoSinContenido } from './PiezasDelPaso'

const TEXTO_SIN_CERRAR = 'Cuando se cierren todas las tarjetas, aquí cierras el torneo.'

export function TarjetasPorFinalizar({ tournamentId, onIrAEnJuego }: { tournamentId: string; onIrAEnJuego: () => void }) {
  const { lectura } = useTarjetasDeGrupo(tournamentId)
  const userId = lectura.estado === 'listo' ? lectura.userId : null
  const abiertas = lectura.estado === 'listo' && lectura.porGrupos ? lectura.tarjetas.filter(tarjetaEnCurso) : []
  if (abiertas.length === 0) return <PasoSinContenido>{TEXTO_SIN_CERRAR}</PasoSinContenido>
  const n = abiertas.length
  return (
    <section
      data-testid="tarjetas-por-finalizar"
      aria-labelledby="tarjetas-por-finalizar-titulo"
      style={{ margin: '16px 0', padding: 16, borderRadius: 16, background: 'var(--bg-surface)', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 12 }}
    >
      <div>
        <h2 id="tarjetas-por-finalizar-titulo" style={{ margin: 0, fontSize: 18, fontWeight: 700, color: 'var(--text)' }}>
          {n === 1 ? 'Falta finalizar 1 tarjeta' : `Falta finalizar ${n} tarjetas`}
        </h2>
        <p style={{ margin: '4px 0 0', fontSize: 15, lineHeight: 1.4, color: 'var(--text-2)' }}>
          Con todas finalizadas aparece «Cerrar torneo».
        </p>
      </div>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column' }}>
        {abiertas.map((t) => {
          const anota = textoDeQuienAnota(t, userId)
          return (
            <li key={t.grupoId} style={{ padding: '10px 0', borderTop: '1px solid var(--border)', fontSize: 16, color: 'var(--text)', overflowWrap: 'anywhere' }}>
              {t.nombre}
              {anota && <span style={{ color: 'var(--text-2)', fontSize: 14 }}> · {anota}</span>}
            </li>
          )
        })}
      </ul>
      <button
        type="button"
        onClick={onIrAEnJuego}
        style={{ minHeight: 48, borderRadius: 12, background: 'transparent', color: 'var(--brand-on-bg)', border: '1.5px solid var(--brand-on-bg)', fontFamily: 'inherit', fontSize: 16, fontWeight: 700, cursor: 'pointer' }}
      >
        Ir a En juego
      </button>
    </section>
  )
}
