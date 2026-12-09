// Franja «en juego · Ir» arriba del Resumen (y de Rondas): la ronda o el torneo que el jugador tiene en
// curso (`elegirEnJuego`). «Ir» lleva al scorer a quien anota y a la vista en vivo al resto (`rutaDeEnJuego`).
// Sin nada en juego, no ocupa espacio.
import Link from 'next/link'
import type { EnJuegoVM } from '@/lib/mi-golf/view-models'
import { rutaDeEnJuego, textosDeEnJuego } from '@/lib/mi-golf/resumen-presentacion'
import { BloqueError, BOTON_PRIMARIO, SECUNDARIO } from './piezas'

export function FranjaEnJuego({ enJuego }: { enJuego: EnJuegoVM }) {
  if (enJuego.estado === 'nada') return null
  if (enJuego.estado === 'error') {
    return <BloqueError>No pudimos revisar si tienes una ronda en juego. Si estás jugando, entra desde Jugar.</BloqueError>
  }
  const { titulo, detalle } = textosDeEnJuego(enJuego)
  return (
    <div style={{
      marginTop: 16, display: 'flex', alignItems: 'center', gap: 12, padding: '12px 12px 12px 16px', borderRadius: 12,
      background: 'var(--bg-surface)', border: '1px solid var(--brand)',
    }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <b style={{ display: 'flex', alignItems: 'center', fontSize: 16, fontWeight: 600, color: 'var(--text)' }}>
          <span aria-hidden style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--status-live-fg)', marginRight: 6, flex: 'none' }} />
          {titulo}
        </b>
        <span style={SECUNDARIO}>{detalle}</span>
      </div>
      <Link href={rutaDeEnJuego(enJuego)} style={BOTON_PRIMARIO}>Ir</Link>
    </div>
  )
}
