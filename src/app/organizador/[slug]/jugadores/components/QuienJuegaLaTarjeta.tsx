// components/QuienJuegaLaTarjeta.tsx
//
// Quién juega una tarjeta de la torre (pestaña En juego) y cómo va (inbox Juanjo 10-dic 22757191: «no se entiende ni
// quiénes juegan cada match»). Arriba el nombre del match y su marcador; abajo un jugador por línea con su nombre
// COMPLETO. En la copa, el equipo 1 arriba (`ordenarPorEquipo`, ya ordenado en `detalleDeLaTarjeta`), con la barra de
// su color y el nombre del equipo en texto (no depende solo del color), igual que la tarjeta del match en Grupos. En bola
// compartida (Padre-Hijo) una tarjeta lleva dos parejas: una línea por pareja («Lamarca / Lamarca Jr.») y «vs» entre ellas.

import { EQUIPO_DE_COPA } from '@/lib/torneo/colores-de-copa'
import type { DetalleDeLaTarjeta } from '../hooks/salidas-de-la-torre'

export function QuienJuegaLaTarjeta({ nombre, detalle, alerta }: {
  /** «Match 1»; null cuando la salida tiene una sola tarjeta (el título de la salida ya basta). */
  nombre: string | null
  detalle: DetalleDeLaTarjeta | undefined
  /** La tarjeta atrasada: su nombre en rojo, para que se vea cuál de la salida es. */
  alerta: boolean
}) {
  const marcador = detalle?.marcador ?? null
  const jugadores = detalle?.jugadores ?? []
  const parejas = detalle?.parejas ?? []
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      {(nombre || marcador) && (
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', columnGap: 12, flexWrap: 'wrap' }}>
          {nombre && (
            <span data-testid="torre-nombre-tarjeta" style={{ fontSize: 14, fontWeight: 700, color: alerta ? 'var(--status-closed-fg)' : 'var(--text-2)' }}>
              {nombre}
            </span>
          )}
          {marcador && (
            <span data-testid="torre-marcador" style={{ fontSize: 16, fontWeight: 700, color: 'var(--text)', marginLeft: 'auto', overflowWrap: 'anywhere' }}>
              {marcador}
            </span>
          )}
        </div>
      )}
      {parejas.length > 0 && (
        <ul aria-label={nombre ? `Parejas de ${nombre}` : 'Parejas'} style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
          {parejas.map((p, i) => (
            <li key={`${i}-${p.join('/')}`} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              {i > 0 && <span aria-hidden="true" style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-2)' }}>vs</span>}
              <span data-testid="torre-pareja" style={{ fontSize: 16, fontWeight: 600, lineHeight: 1.35, color: 'var(--text)', overflowWrap: 'anywhere' }}>
                {p.join(' / ')}
              </span>
            </li>
          ))}
        </ul>
      )}
      {jugadores.length > 0 && (
        <ul aria-label={nombre ? `Juegan ${nombre}` : 'Juegan'} style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
          {jugadores.map((j, i) => {
            const colores = j.lado ? EQUIPO_DE_COPA[j.lado] : null
            return (
              <li key={`${i}-${j.nombre}`} data-testid="torre-jugador" data-lado={j.lado ?? undefined} style={{ display: 'flex', alignItems: 'stretch', gap: 10 }}>
                {colores && (
                  <span aria-hidden="true" data-testid="torre-barra-equipo" style={{ flexShrink: 0, width: 4, borderRadius: 2, background: colores.relleno }} />
                )}
                <span style={{ minWidth: 0, display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 8 }}>
                  <span style={{ fontSize: 16, fontWeight: 600, lineHeight: 1.35, color: 'var(--text)', overflowWrap: 'anywhere' }}>{j.nombre}</span>
                  {j.equipo && colores && (
                    <span style={{ fontSize: 13, fontWeight: 600, color: colores.texto }}>{j.equipo}</span>
                  )}
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
