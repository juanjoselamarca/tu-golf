// Pestaña Rondas (provisional hasta el PR4, que trae la lista completa con filtros): la ronda
// en juego, cuántas rondas llevas, tus récords de 18 y 9 hoyos y el acceso al historial.
import Link from 'next/link'
import { RUTA_NUEVA_RONDA } from '@/lib/rutas'
import type { RecordVM, RondasVM } from '@/lib/mi-golf/view-models'
import { lugarYFecha, textoVsPar } from '@/lib/mi-golf/resumen-presentacion'
import { FranjaEnJuego } from '../resumen/FranjaEnJuego'
import { Reintentar } from '../resumen/Reintentar'
import { BloqueError, BOTON_PRIMARIO, H2, Monograma, SECCION, SECUNDARIO } from '../resumen/piezas'

const RUTA_HISTORIAL = '/perfil/historial'

function Record({ titulo, r }: { titulo: string; r: RecordVM }) {
  const contenido = (
    <>
      <Monograma texto={r.club.monograma} />
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ ...SECUNDARIO, display: 'block' }}>{titulo}</span>
        <b style={{ display: 'block', fontSize: 16, fontWeight: 600, color: 'var(--text)' }}>{lugarYFecha(r.club, r.fecha)}</b>
      </span>
      <span style={{ textAlign: 'right' }}>
        <b className="num" style={{ display: 'block', fontSize: 24, fontWeight: 600, color: 'var(--text)', lineHeight: 1.1 }}>{r.score}</b>
        <span className="num" style={SECUNDARIO}>{textoVsPar(r.vsPar)}</span>
      </span>
    </>
  )
  const estilo = { display: 'flex', alignItems: 'center', gap: 12, minHeight: 64, padding: '12px 0', borderTop: '1px solid var(--surface-border)' } as const
  return <div style={estilo}>{contenido}</div>
}

export function RondasTab({ vm }: { vm: RondasVM }) {
  const { lista } = vm
  return (
    <div style={{ maxWidth: 640, margin: '0 auto', padding: '0 16px 48px' }}>
      {(lista.estado === 'error' || vm.enJuego.estado === 'error') && <Reintentar texto="No pudimos cargar todas tus rondas." />}
      <FranjaEnJuego enJuego={vm.enJuego} />
      <section aria-labelledby="mg-rondas" style={{ ...SECCION, marginTop: 24 }}>
        <h2 id="mg-rondas" style={H2}>Tus rondas</h2>
        {lista.estado === 'error' && <BloqueError>No pudimos cargar tus rondas.</BloqueError>}
        {lista.estado === 'ok' && (
          <>
            <p style={{ ...SECUNDARIO, margin: '4px 0 12px' }}>
              {lista.total === 0 ? 'Aún no tienes rondas.' : lista.total === 1 ? '1 ronda jugada' : `${lista.total} rondas jugadas`}
            </p>
            {lista.record18 && <Record titulo="Tu récord en 18 hoyos" r={lista.record18} />}
            {lista.record9 && <Record titulo="Tu récord en 9 hoyos" r={lista.record9} />}
          </>
        )}
        <Link href={lista.estado === 'ok' && lista.total === 0 ? RUTA_NUEVA_RONDA : RUTA_HISTORIAL} style={{ ...BOTON_PRIMARIO, marginTop: 16 }}>
          {lista.estado === 'ok' && lista.total === 0 ? 'Anotar una ronda' : 'Ver todas tus rondas'}
        </Link>
      </section>
    </div>
  )
}
