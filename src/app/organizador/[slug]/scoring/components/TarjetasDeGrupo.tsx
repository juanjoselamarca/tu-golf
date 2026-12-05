// Tarjetas de un torneo que juega por grupos: una fila por grupo con su salida, sus jugadores y el botón a SU tarjeta
// (la misma que anota el grupo y que lee el leaderboard). Reemplaza al scoring por jugador, que en este camino no cuenta.

import Link from 'next/link'
import { horaDeSalidaEnChile } from '@/lib/fecha-chile'
import { elScorerDelGrupoDejaAnotar } from '@/golf/ronda-libre/permisos'
import { isTeamFormat } from '@/golf/formats'
import { admiteCambioDeAnotador, admiteReabrir, tarjetaEnCurso, type TarjetaDeGrupo } from '@/lib/data/tournaments/tarjetas-de-grupo'
import { textoDeQuienAnota } from '@/golf/torneo/quien-anota'

// Radios y tamaños de DESIGN.md §4 y §13: botón 12 px, tarjeta 16 px, texto de la escala (16 / 14).
const BOTON: React.CSSProperties = {
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minHeight: '44px', padding: '0 16px',
  borderRadius: '12px', fontSize: '16px', fontWeight: 600, textDecoration: 'none', whiteSpace: 'nowrap', flexShrink: 0,
}
/** Acción secundaria de la tarjeta (cambiar anotador, reabrir): comparte la fila con la principal. */
const BOTON_SECUNDARIO: React.CSSProperties = {
  ...BOTON, flex: '1 1 auto', background: 'transparent', color: 'var(--brand-on-bg)', border: '1px solid var(--surface-border)',
  fontFamily: 'inherit', cursor: 'pointer',
}
/** La acción principal (anotar o ver la tarjeta) va primero y crece: es el toque que el comité busca en la cancha. */
const PRINCIPAL: React.CSSProperties = { ...BOTON, flex: '1 1 auto' }

export function TarjetasDeGrupo({ tarjetas, slug, userId, onCambiarAnotador, onReabrir }: {
  tarjetas: TarjetaDeGrupo[]
  slug: string
  userId: string | null
  /** Abre «¿Quién anota?» de ese grupo (solo tarjetas en curso, no demo: `admiteCambioDeAnotador`). */
  onCambiarAnotador?: (grupoId: string) => void
  /** Abre «¿Reabrir …?» de una tarjeta cerrada (`admiteReabrir`). Solo se pasa con el torneo en juego. */
  onReabrir?: (grupoId: string) => void
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
        <p style={{ margin: 0, fontSize: '14px', color: 'var(--text-2)' }}>Cada grupo se anota en su tarjeta.</p>
        <Link href={`/torneo/${slug}`} style={{ ...BOTON, color: 'var(--brand-on-bg)', border: '1px solid var(--surface-border)' }}>
          Ver leaderboard
        </Link>
      </div>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: '12px' }}>
        {tarjetas.map((t) => {
          const hora = horaDeSalidaEnChile(t.teeTime)
          const puedeAnotar = elScorerDelGrupoDejaAnotar({ formato_juego: t.formatoJuego, admin_mode: t.adminMode, admin_user_id: t.anotador?.userId ?? null, grupos_de_torneo: [t.grupoId] }, userId)
          // Quién lleva la tarjeta: su anotador real (el de la tarjeta, no el del grupo) o, sin él, cada jugador.
          const anota = textoDeQuienAnota(t, userId)
          const cambiable = !!onCambiarAnotador && !!userId && admiteCambioDeAnotador(t)
          const reabrible = !!onReabrir && !!userId && admiteReabrir(t)
          // Individual sin anotador y el organizador juega en el grupo: anota su propia fila, como cada jugador.
          const anotaSuFila = !puedeAnotar && !t.adminMode && !isTeamFormat(t.formatoJuego) && !!userId && t.cuentas.some((c) => c.userId === userId)
          return (
            <li
              key={t.grupoId}
              style={{ background: 'var(--card-bg)', border: '1px solid var(--surface-border)', borderRadius: '16px', padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px' }}
            >
              {/* A 390 px el botón al lado del texto partía los nombres en dos líneas: el texto usa todo el ancho y
                  las acciones bajan a su propia fila. */}
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: '16px', fontWeight: 600, color: 'var(--text)' }}>
                  {t.nombre}{hora && <span style={{ fontWeight: 400, color: 'var(--text-2)' }}> · {hora}</span>}
                </div>
                <div style={{ fontSize: '14px', color: 'var(--text-2)', marginTop: '2px', overflowWrap: 'anywhere' }}>
                  {t.jugadores.length > 0 ? t.jugadores.join(' · ') : 'Sin jugadores'}
                </div>
                {tarjetaEnCurso(t) && anota && (
                  <div style={{ fontSize: '14px', color: 'var(--text-2)', marginTop: '2px' }}>{anota}</div>
                )}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                {t.codigo == null ? (
                  <span style={{ fontSize: '14px', color: 'var(--text-2)', flex: '1 1 auto', alignSelf: 'center' }}>Sin tarjeta</span>
                ) : !t.cerrada && anotaSuFila ? (
                  <Link href={`/ronda-libre/${t.codigo}/score`} style={{ ...PRINCIPAL, background: 'var(--brand)', color: 'var(--brand-dark)' }}>
                    Anotar
                  </Link>
                ) : t.cerrada || !puedeAnotar ? (
                  // Cerrada, o la lleva otro teléfono: se mira (un «Anotar» acá rebotaría a la ronda en vivo).
                  <Link href={`/ronda-libre/${t.codigo}`} style={{ ...PRINCIPAL, color: 'var(--text)', border: '1px solid var(--surface-border)' }}>
                    Ver tarjeta
                  </Link>
                ) : (
                  <Link href={`/ronda-libre/${t.codigo}/score-grupo`} style={{ ...PRINCIPAL, background: 'var(--brand)', color: 'var(--brand-dark)' }}>
                    Anotar
                  </Link>
                )}
                {cambiable && (
                  <button
                    type="button"
                    onClick={() => onCambiarAnotador(t.grupoId)}
                    aria-label={`Cambiar anotador de ${t.nombre}`}
                    style={BOTON_SECUNDARIO}
                  >
                    Cambiar anotador
                  </button>
                )}
                {reabrible && (
                  <button
                    type="button"
                    onClick={() => onReabrir(t.grupoId)}
                    aria-label={`Reabrir la tarjeta de ${t.nombre}`}
                    style={BOTON_SECUNDARIO}
                  >
                    Reabrir
                  </button>
                )}
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/** Mientras se sabe si el torneo juega por grupos (o si esa lectura falló). */
export function EsperandoTarjetas({ error, onReintentar }: { error: boolean; onReintentar: () => void }) {
  return (
    <div style={{ background: 'var(--card-bg)', border: '1px solid var(--surface-border)', borderRadius: '16px', padding: '32px', textAlign: 'center', color: 'var(--text-2)' }}>
      {error ? (
        <>
          <div style={{ color: 'var(--status-closed-fg)', marginBottom: '16px' }}>No pudimos cargar las tarjetas.</div>
          <button
            type="button"
            onClick={onReintentar}
            style={{ background: 'rgba(196,153,42,0.12)', color: 'var(--brand-on-bg)', border: '1px solid rgba(196,153,42,0.3)', padding: '10px 24px', borderRadius: '8px', fontSize: '14px', cursor: 'pointer', minHeight: '44px' }}
          >
            Reintentar
          </button>
        </>
      ) : (
        <>Cargando tarjetas...</>
      )}
    </div>
  )
}
