// Tarjetas de un torneo que juega por grupos, por salida (en orden de hora y numeradas): una fila por grupo con sus jugadores y el botón a SU tarjeta
// (la misma que anota el grupo y que lee el leaderboard). Reemplaza al scoring por jugador, que en este camino no cuenta.

import Link from 'next/link'
import { horaDeSalidaEnChile } from '@/lib/fecha-chile'
import { elScorerDelGrupoDejaAnotar } from '@/golf/ronda-libre/permisos'
import { isTeamFormat } from '@/golf/formats'
import { admiteCambioDeAnotador, admiteReabrir, tarjetaEnCurso, type TarjetaDeGrupo } from '@/lib/data/tournaments/tarjetas-de-grupo'
import { quedoSinAnotador, textoDeQuienAnota, TEXTO_SIN_ANOTADOR } from '@/golf/torneo/quien-anota'
import { hayHoraDeSalida, salidasPorHora } from '@/golf/torneo/salidas'
import { FONT_SIZE } from '@/lib/font-size'

// DESIGN.md §4 y §13: tres tamaños (18 la salida, 16 el grupo, 14 lo secundario), botón 12 px, tarjeta 16 px, filas con
// divisor dentro de la tarjeta de la salida. Una acción principal por grupo; cambiar anotador y reabrir son texto.
const BOTON: React.CSSProperties = {
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minHeight: '44px', padding: '0 16px',
  borderRadius: '12px', fontSize: FONT_SIZE.body, fontWeight: 600, textDecoration: 'none', whiteSpace: 'nowrap', flexShrink: 0,
}
const ANOTAR: React.CSSProperties = { ...BOTON, background: 'var(--brand)', color: 'var(--brand-dark)' }
const VER: React.CSSProperties = { ...BOTON, color: 'var(--text)', border: '1px solid var(--surface-border)' }
/** Acción secundaria (cambiar anotador, reabrir): un link de texto con área táctil de 44 px, no un segundo botón. */
const ACCION_DE_TEXTO: React.CSSProperties = {
  display: 'inline-flex', alignItems: 'center', minHeight: '44px', padding: '0 4px', margin: '0 -4px', background: 'transparent',
  border: 'none', fontFamily: 'inherit', fontSize: FONT_SIZE.small, fontWeight: 600, color: 'var(--brand-on-bg)', cursor: 'pointer',
}
const SECUNDARIO: React.CSSProperties = { fontSize: FONT_SIZE.small, color: 'var(--text-2)' }

export function TarjetasDeGrupo({ tarjetas, userId, onCambiarAnotador, onReabrir }: {
  tarjetas: TarjetaDeGrupo[]
  userId: string | null
  /** Abre «¿Quién anota?» de ese grupo (solo tarjetas en curso, no demo: `admiteCambioDeAnotador`). */
  onCambiarAnotador?: (grupoId: string) => void
  /** Abre «¿Reabrir …?» de una tarjeta cerrada (`admiteReabrir`). Solo se pasa con el torneo en juego. */
  onReabrir?: (grupoId: string) => void
}) {
  // Por hora y numeradas, las de la misma hora juntas (`salidasPorHora`, Juanjo 10-dic). El leaderboard se abre desde la
  // cabecera («Leaderboard ↗»): un solo acceso (LB-31).
  const salidas = salidasPorHora(tarjetas, (t) => t.teeTime)
  const filas = (grupos: TarjetaDeGrupo[]) => (
    <ul style={{ listStyle: 'none', margin: 0, padding: '0 16px', background: 'var(--card-bg)', border: '1px solid var(--surface-border)', borderRadius: '16px' }}>
      {grupos.map((t, i) => (
        <FilaDelGrupo
          key={t.grupoId} t={t} userId={userId} primera={i === 0}
          onCambiarAnotador={onCambiarAnotador} onReabrir={onReabrir}
        />
      ))}
    </ul>
  )
  // Sin ninguna hora no hay salidas que numerar: una sola lista, en el orden recibido.
  if (!hayHoraDeSalida(salidas)) return filas(salidas.flatMap((s) => s.grupos))
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {salidas.map((s) => {
        const hora = horaDeSalidaEnChile(s.hora)
        return (
          <section key={s.grupos[0].grupoId} aria-label={hora ? `Salida ${s.numero}, ${hora}` : `Salida ${s.numero}`} data-testid="tarjetas-salida">
            {/* Como una hoja de salidas: el número a la izquierda, la hora a la derecha. */}
            <h3 style={{ margin: '0 0 8px', display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', fontSize: FONT_SIZE.h2, fontWeight: 600, color: 'var(--text)' }}>
              <span>Salida {s.numero}</span>
              {hora && <span className="num">{hora}</span>}
            </h3>
            {filas(s.grupos)}
          </section>
        )
      })}
    </div>
  )
}

function FilaDelGrupo({ t, userId, primera, onCambiarAnotador, onReabrir }: {
  t: TarjetaDeGrupo
  userId: string | null
  primera: boolean
  onCambiarAnotador?: (grupoId: string) => void
  onReabrir?: (grupoId: string) => void
}) {
  const puedeAnotar = elScorerDelGrupoDejaAnotar({ formato_juego: t.formatoJuego, admin_mode: t.adminMode, admin_user_id: t.anotador?.userId ?? null, grupos_de_torneo: [t.grupoId] }, userId)
  // Quién lleva la tarjeta: su anotador real (el de la tarjeta, no el del grupo) o, sin él, cada jugador.
  const anota = tarjetaEnCurso(t) ? textoDeQuienAnota(t, userId) : null
  const cambiable = !!onCambiarAnotador && !!userId && admiteCambioDeAnotador(t)
  const reabrible = !!onReabrir && !!userId && admiteReabrir(t)
  // Sin anotador y con botón al lado: «Sin anotador» + «Elegir» (no «Nadie anota: elige anotador» + «Cambiar»).
  const elegir = cambiable && !!anota && quedoSinAnotador(t)
  // Individual sin anotador y el organizador juega en el grupo: anota su propia fila, como cada jugador.
  const anotaSuFila = !puedeAnotar && !t.adminMode && !isTeamFormat(t.formatoJuego) && !!userId && t.cuentas.some((c) => c.userId === userId)
  return (
    <li
      data-testid="tarjetas-grupo"
      style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', padding: '16px 0', borderTop: primera ? undefined : '1px solid var(--surface-border)' }}
    >
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: FONT_SIZE.body, fontWeight: 600, color: 'var(--text)', overflowWrap: 'anywhere' }}>{t.nombre}</div>
        <div style={{ ...SECUNDARIO, marginTop: '2px', overflowWrap: 'anywhere' }}>
          {t.jugadores.length > 0 ? t.jugadores.join(' · ') : 'Sin jugadores'}
        </div>
        {anota && (
          <div style={{ ...SECUNDARIO, marginTop: '2px', overflowWrap: 'anywhere' }}>{elegir ? TEXTO_SIN_ANOTADOR : anota}</div>
        )}
        {/* Las acciones de texto, siempre en su propia línea bajo el texto: el mismo lugar en todas las filas, sin
            depender de cuánto mida el nombre del anotador (revisión 10-dic). */}
        {(cambiable || reabrible) && (
          <div style={{ display: 'flex', alignItems: 'center', columnGap: '16px' }}>
            {cambiable && (
              <button
                type="button" onClick={() => onCambiarAnotador(t.grupoId)} style={ACCION_DE_TEXTO}
                aria-label={elegir ? `Elegir anotador de ${t.nombre}` : `Cambiar anotador de ${t.nombre}`}
              >
                {elegir ? 'Elegir' : 'Cambiar'}
              </button>
            )}
            {reabrible && (
              <button type="button" onClick={() => onReabrir(t.grupoId)} aria-label={`Reabrir la tarjeta de ${t.nombre}`} style={ACCION_DE_TEXTO}>
                Reabrir
              </button>
            )}
          </div>
        )}
      </div>
      {t.codigo == null ? (
        <span style={{ ...SECUNDARIO, alignSelf: 'center', flexShrink: 0 }}>Sin tarjeta</span>
      ) : !t.cerrada && anotaSuFila ? (
        <Link href={`/ronda-libre/${t.codigo}/score`} style={ANOTAR}>Anotar</Link>
      ) : t.cerrada || !puedeAnotar ? (
        // Cerrada, o la lleva otro teléfono: se mira (un «Anotar» acá rebotaría a la ronda en vivo).
        <Link href={`/ronda-libre/${t.codigo}`} style={VER}>Ver tarjeta</Link>
      ) : (
        <Link href={`/ronda-libre/${t.codigo}/score-grupo`} style={ANOTAR}>Anotar</Link>
      )}
    </li>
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
            style={{ background: 'rgba(196,153,42,0.12)', color: 'var(--brand-on-bg)', border: '1px solid rgba(196,153,42,0.3)', padding: '10px 24px', borderRadius: '8px', fontSize: FONT_SIZE.small, cursor: 'pointer', minHeight: '44px' }}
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
