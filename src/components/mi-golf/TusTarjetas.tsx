// src/components/mi-golf/TusTarjetas.tsx
// «Tus tarjetas»: las tarjetas en curso que anota este usuario (`fetchTarjetasQueAnoto`), arriba de todo en Mi Golf.
// El día de un evento es lo único que el anotador necesita: el 10-dic el del Ryder (hoyos 1-9) pasa al Padre-Hijo
// (10-18) desde esta misma lista, sin buscar el link en WhatsApp. Cada fila es un link de 64 px de alto que abre el
// scorer; con guante y al sol se toca la fila entera.

import Link from 'next/link'
import { rutaDeLaTarjeta, type TarjetaQueAnoto } from '@/lib/data/tournaments/tarjetas-que-anoto'
import { TEXT, TEXT_2, BORDER } from './competencia-tokens'

export function TusTarjetas({ tarjetas }: { tarjetas: readonly TarjetaQueAnoto[] }) {
  if (tarjetas.length === 0) return null
  return (
    <section aria-labelledby="tus-tarjetas" style={{ marginBottom: '20px' }}>
      <h2 id="tus-tarjetas" style={{ margin: '0 0 8px', fontSize: '13px', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: TEXT_2 }}>
        Tus tarjetas
      </h2>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {tarjetas.map((t) => (
          <li key={t.rondaId}>
            <Link
              href={rutaDeLaTarjeta(t.codigo)}
              style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px',
                minHeight: '64px', padding: '10px 12px 10px 16px', borderRadius: '12px',
                border: `1px solid ${BORDER}`, background: 'var(--bg-card, var(--bg))', color: TEXT, textDecoration: 'none',
              }}
            >
              <span style={{ minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: '16px', fontWeight: 700, lineHeight: 1.25, overflowWrap: 'anywhere' }}>
                  {t.torneo?.nombre ?? t.cancha ?? 'Ronda'}
                </span>
                <span style={{ display: 'block', fontSize: '14px', color: TEXT_2, marginTop: '2px' }}>
                  {t.torneo ? (t.torneo.grupo ?? 'Tarjeta del torneo') : 'Ronda libre'}
                </span>
              </span>
              {/* Dorado sólido + navy: 7.35:1 en los dos modos (mismo par que el hero de la ronda activa). */}
              <span style={{
                flexShrink: 0, display: 'inline-flex', alignItems: 'center', minHeight: '44px', padding: '0 16px',
                borderRadius: '10px', background: 'var(--brand)', color: 'var(--brand-dark)', fontSize: '15px', fontWeight: 700,
              }}>
                Anotar
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
