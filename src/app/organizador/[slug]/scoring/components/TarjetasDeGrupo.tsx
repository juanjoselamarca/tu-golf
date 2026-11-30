// Tarjetas de un torneo que juega por grupos: una fila por grupo con su salida, sus jugadores y el botón a SU tarjeta
// (la misma que anota el grupo y que lee el leaderboard). Reemplaza al scoring por jugador, que en este camino no cuenta.

import Link from 'next/link'
import { horaDeSalidaEnChile } from '@/lib/fecha-chile'
import type { TarjetaDeGrupo } from '@/lib/data/tournaments/tarjetas-de-grupo'

const BOTON: React.CSSProperties = {
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minHeight: '44px', padding: '0 18px',
  borderRadius: '10px', fontSize: '15px', fontWeight: 600, textDecoration: 'none', whiteSpace: 'nowrap',
}

export function TarjetasDeGrupo({ tarjetas, slug }: { tarjetas: TarjetaDeGrupo[]; slug: string }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
        <p style={{ margin: 0, fontSize: '14px', color: 'var(--text-2)' }}>Cada grupo se anota en su tarjeta.</p>
        <Link href={`/torneo/${slug}`} style={{ ...BOTON, color: 'var(--brand-on-bg)', border: '1px solid var(--surface-border)' }}>
          Ver leaderboard
        </Link>
      </div>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: '10px' }}>
        {tarjetas.map((t) => {
          const hora = horaDeSalidaEnChile(t.teeTime)
          return (
            <li
              key={t.grupoId}
              style={{ background: 'var(--card-bg)', border: '1px solid var(--surface-border)', borderRadius: '12px', padding: '14px 16px', display: 'flex', alignItems: 'center', gap: '12px' }}
            >
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: '16px', fontWeight: 600, color: 'var(--text)' }}>
                  {t.nombre}{hora && <span style={{ fontWeight: 400, color: 'var(--text-2)' }}> · {hora}</span>}
                </div>
                <div style={{ fontSize: '14px', color: 'var(--text-2)', marginTop: '2px', overflowWrap: 'anywhere' }}>
                  {t.jugadores.length > 0 ? t.jugadores.join(' · ') : 'Sin jugadores'}
                </div>
              </div>
              {t.codigo == null ? (
                <span style={{ fontSize: '14px', color: 'var(--text-2)' }}>Sin tarjeta</span>
              ) : t.cerrada ? (
                <Link href={`/ronda-libre/${t.codigo}`} style={{ ...BOTON, color: 'var(--text)', border: '1px solid var(--surface-border)' }}>
                  Ver tarjeta
                </Link>
              ) : (
                <Link href={`/ronda-libre/${t.codigo}/score-grupo`} style={{ ...BOTON, background: 'var(--brand)', color: 'var(--brand-dark)' }}>
                  Anotar
                </Link>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
