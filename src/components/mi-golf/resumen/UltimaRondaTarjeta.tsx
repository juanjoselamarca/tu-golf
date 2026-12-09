// La última ronda del Resumen: club oficial, score con su vs par, conteo de la tarjeta y su
// diferencial; el hoyo a hoyo se abre con la tarjeta real (`Scorecard` incrustada).
import Link from 'next/link'
import { RUTA_NUEVA_RONDA } from '@/lib/rutas'
import { ChevronDown, ChevronUp } from '@/components/icons'
import Scorecard from '@/components/Scorecard'
import { FranjaDeConteo } from '@/components/scorecard/ScorecardStats'
import { textosDeHoyosEstimados } from '@/golf/core/textos-hoyos-estimados'
import { rangoDeHoyos } from '@/golf/ronda-libre/juego-en-vivo'
import type { UltimaRondaVM } from '@/lib/mi-golf/view-models'
import { detalleDeRonda, diferencialALaDecima, textoDelDiferencial, textoVsPar } from '@/lib/mi-golf/resumen-presentacion'
import { tarjetaParaScorecard } from '@/lib/mi-golf/tarjeta-para-scorecard'
import { BloqueError, BOTON_PRIMARIO, ENLACE, Monograma, SECUNDARIO, TARJETA } from './piezas'

export function UltimaRondaTarjeta({ ronda, hoyosAbiertos, alternarHoyos }: {
  ronda: UltimaRondaVM
  hoyosAbiertos: boolean
  alternarHoyos: () => void
}) {
  if (ronda.estado === 'error') return <BloqueError>No pudimos cargar tu última ronda.</BloqueError>
  if (ronda.estado === 'vacio') {
    return (
      <div style={{ ...TARJETA, padding: '24px 16px', textAlign: 'center' }}>
        <b style={{ display: 'block', fontSize: 18, fontWeight: 600, color: 'var(--text)' }}>Aún no tienes rondas</b>
        <p style={{ ...SECUNDARIO, margin: '8px auto 0', maxWidth: 280, lineHeight: 1.45 }}>
          Anota tu primera ronda y aquí verás tu tarjeta, tu diferencial y tu índice.
        </p>
        <Link href={RUTA_NUEVA_RONDA} style={{ ...BOTON_PRIMARIO, marginTop: 16, minHeight: 48 }}>Anotar una ronda</Link>
      </div>
    )
  }
  const vsPar = textoVsPar(ronda.vsPar)
  const { holes, scores } = tarjetaParaScorecard(ronda.tarjeta, ronda.pares)
  return (
    <div style={TARJETA}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 16 }}>
        <Monograma texto={ronda.club.monograma} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <b style={{ display: 'block', fontSize: 16, fontWeight: 600, color: 'var(--text)' }}>{ronda.club.nombre}</b>
          <span style={SECUNDARIO}>{detalleDeRonda(ronda)}</span>
        </div>
        <div style={{ textAlign: 'right' }}>
          <b className="num" style={{ display: 'block', fontSize: 24, fontWeight: 600, lineHeight: 1.1, color: 'var(--text)' }}>{ronda.gross}</b>
          {vsPar && <span className="num" style={SECUNDARIO}>{vsPar}</span>}
        </div>
      </div>
      {hoyosAbiertos && !ronda.soloTotal && (
        <div id={`mg-hoyos-${ronda.id}`}>
          <Scorecard holes={holes} scores={scores} courseHandicap={0} modo="gross" formato="stroke_play" incrustada />
        </div>
      )}
      {ronda.conteo && (
        <div style={{ borderTop: '1px solid var(--surface-border)', background: 'var(--surface-soft)', padding: '10px 8px' }}>
          <FranjaDeConteo conteo={ronda.conteo} legible />
        </div>
      )}
      {ronda.hoyosEstimados.length > 0 && <AvisoEstimados posiciones={ronda.hoyosEstimados} conConteo={ronda.conteo != null} />}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '2px 16px', minHeight: 48, borderTop: '1px solid var(--surface-border)' }}>
        <span style={SECUNDARIO}>
          {ronda.diferencial != null
            ? <>Diferencial <b className="num" style={{ color: 'var(--text)', fontWeight: 600 }}>{diferencialALaDecima(ronda.diferencial)}</b></>
            : textoDelDiferencial(null)}
        </span>
        {ronda.soloTotal ? (
          <span style={SECUNDARIO}>Solo total</span>
        ) : (
          <button type="button" onClick={alternarHoyos} aria-expanded={hoyosAbiertos} aria-controls={`mg-hoyos-${ronda.id}`} style={ENLACE}>
            {hoyosAbiertos ? 'Ocultar hoyos' : 'Ver hoyo a hoyo'}
            {hoyosAbiertos ? <ChevronUp aria-hidden size={16} /> : <ChevronDown aria-hidden size={16} />}
          </button>
        )}
      </div>
    </div>
  )
}

/**
 * Hoyos con score estimado (WHS): la tarjeta los muestra, pero el conteo no los suma. Sin
 * este aviso, tarjeta y franja no cuadran. Las posiciones son las de la tarjeta (hoyo = posición + 1).
 */
function AvisoEstimados({ posiciones, conConteo }: { posiciones: number[]; conConteo: boolean }) {
  const t = textosDeHoyosEstimados(posiciones.length)
  const cuales = rangoDeHoyos(posiciones.map((p) => p + 1))
  return (
    <div role="note" style={{ borderTop: '1px solid var(--surface-border)', padding: '12px 16px' }}>
      <b style={{ display: 'block', fontSize: 14, fontWeight: 600, color: 'var(--text)' }}>{t.titulo}: {cuales}</b>
      <p style={{ ...SECUNDARIO, fontSize: 13, lineHeight: 1.45, margin: '4px 0 0' }}>
        {t.explicacion}{conConteo ? ' No entran en el conteo.' : ''}
      </p>
    </div>
  )
}
