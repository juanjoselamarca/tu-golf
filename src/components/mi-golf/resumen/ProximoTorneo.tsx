// «Tu próximo torneo»: el primero por fecha donde el jugador está aprobado. Sin torneo, la
// sección no se muestra.
import Link from 'next/link'
import type { ProximoTorneoVM } from '@/lib/mi-golf/view-models'
import { lugarYFecha } from '@/lib/mi-golf/resumen-presentacion'
import { BloqueError, Chevron, H2, Monograma, SECCION, SECUNDARIO } from './piezas'

export function ProximoTorneo({ torneo }: { torneo: ProximoTorneoVM }) {
  if (torneo.estado === 'ninguno') return null
  return (
    <section aria-labelledby="mg-proximo" style={SECCION}>
      <h2 id="mg-proximo" style={H2}>Tu próximo torneo</h2>
      {torneo.estado === 'error' ? (
        <BloqueError>No pudimos cargar tus torneos. Vuelve a intentarlo en un rato.</BloqueError>
      ) : (
        <Link
          href={`/torneo/${encodeURIComponent(torneo.slug)}`}
          style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 64, padding: '12px 0', marginTop: 4, textDecoration: 'none', borderBottom: '1px solid var(--surface-border)' }}
        >
          {torneo.club && <Monograma texto={torneo.club.monograma} />}
          <span style={{ flex: 1, minWidth: 0 }}>
            <b style={{ display: 'block', fontSize: 16, fontWeight: 600, color: 'var(--text)' }}>{torneo.nombre}</b>
            <span style={SECUNDARIO}>{lugarYFecha(torneo.club, torneo.fechaInicio)}</span>
          </span>
          {torneo.etiquetaDias && <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--text)' }}>{torneo.etiquetaDias}</span>}
          <Chevron />
        </Link>
      )}
    </section>
  )
}
