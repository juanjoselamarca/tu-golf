'use client'

// components/TarjetasPorFinalizar.tsx
//
// Paso «Cierre» con el torneo en juego: qué tarjetas siguen abiertas. «Cerrar torneo» aparece recién cuando se
// finalizan todas (`ultimaRondaCerrada`); sin esta lista el organizador no sabía cuál faltaba (simulación LB Open
// 08-dic). Cada una se finaliza desde «En juego» (fila «Falta finalizar» → «Finalizar»). El estado de cada fila es el
// de la torre (`useTorreDeControl` → `tarjetasAbiertasDeLaTorre`): un solo predicado de «Falta finalizar» en el panel.

import { textoDeQuienAnota } from '@/golf/torneo/quien-anota'
import { textoDelEstadoDeLaSalida } from '@/golf/torneo/estado-de-la-salida'
import { useTorreDeControl } from '../hooks/useTorreDeControl'
import { tarjetasAbiertasDeLaTorre } from '../hooks/salidas-de-la-torre'
import { PasoSinContenido } from './PiezasDelPaso'
import { TorreDesactualizada, TorreSinCargar } from './AvisosDeLaTorre'
import { FONT_SIZE } from '@/lib/font-size'

const TEXTO_SIN_CERRAR = 'Cuando se cierren todas las tarjetas, aquí cierras el torneo.'

export function TarjetasPorFinalizar({ slug, tournamentId, onIrAEnJuego }: { slug: string; tournamentId: string; onIrAEnJuego: () => void }) {
  const { lectura, userId, reintentar, reintentando } = useTorreDeControl({ slug, tournamentId, activo: true })
  // Sin lectura no se afirma que no quedan tarjetas: lo mismo que dice la torre.
  if (lectura.estado === 'error') return <TorreSinCargar reintentar={reintentar} reintentando={reintentando} />
  const abiertas = lectura.estado === 'listo' ? tarjetasAbiertasDeLaTorre(lectura.salidas) : []
  const aviso = lectura.estado === 'listo' && lectura.desactualizado
    ? <TorreDesactualizada lectura={lectura} reintentar={reintentar} reintentando={reintentando} />
    : null
  if (abiertas.length === 0) return <>{aviso}<PasoSinContenido>{TEXTO_SIN_CERRAR}</PasoSinContenido></>
  const n = abiertas.length
  return (
    <>
      {aviso}
      <section
        data-testid="tarjetas-por-finalizar"
        aria-labelledby="tarjetas-por-finalizar-titulo"
        style={{ margin: '16px 0', padding: 16, borderRadius: 16, background: 'var(--bg-surface)', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 12 }}
      >
        <div>
          <h2 id="tarjetas-por-finalizar-titulo" style={{ margin: 0, fontSize: FONT_SIZE.h2, fontWeight: 700, color: 'var(--text)' }}>
            {n === 1 ? 'Queda 1 tarjeta abierta' : `Quedan ${n} tarjetas abiertas`}
          </h2>
          <p style={{ margin: '4px 0 0', fontSize: FONT_SIZE.body, lineHeight: 1.4, color: 'var(--text-2)' }}>
            Con todas finalizadas aparece «Cerrar torneo».
          </p>
        </div>
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column' }}>
          {abiertas.map(({ tarjeta: t, estado }) => {
            const anota = textoDeQuienAnota(t, userId)
            return (
              <li key={t.grupoId} data-estado={estado.tipo} style={{ padding: '10px 0', borderTop: '1px solid var(--border)', fontSize: FONT_SIZE.body, color: 'var(--text)', overflowWrap: 'anywhere' }}>
                {t.nombre}
                <span style={{ color: estado.tipo === 'falta_finalizar' ? 'var(--brand-on-bg)' : 'var(--text-2)', fontWeight: 600 }}> · {textoDelEstadoDeLaSalida(estado)}</span>
                {anota && <span style={{ color: 'var(--text-2)', fontSize: FONT_SIZE.small }}> · {anota}</span>}
              </li>
            )
          })}
        </ul>
        <button
          type="button"
          onClick={onIrAEnJuego}
          style={{ minHeight: 48, borderRadius: 12, background: 'transparent', color: 'var(--brand-on-bg)', border: '1.5px solid var(--brand-on-bg)', fontFamily: 'inherit', fontSize: FONT_SIZE.body, fontWeight: 700, cursor: 'pointer' }}
        >
          Ir a En juego
        </button>
      </section>
    </>
  )
}
