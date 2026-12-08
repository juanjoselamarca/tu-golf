import { Flag, Calendar } from '@/components/icons'
import { cleanCourseName } from '@/components/course-selector/nombre-cancha'
import type { JoinInfoTournament } from '@/lib/data/tournaments/joinFlow'
import { formatLabel } from '@/golf/core/rules'
import { resolveFormatoJuego } from '@/golf/formats'

function formatDate(dateStr: string) {
  // date_start viene como 'YYYY-MM-DD' — agregar mediodía para evitar
  // que el timezone local corra la fecha un día atrás.
  return new Date(dateStr + 'T12:00:00').toLocaleDateString('es-CL', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

/** Ficha del torneo al que el jugador se está inscribiendo: nombre, cancha, fecha y formato. */
export function TarjetaTorneoInscripcion({ tournament, conNombre = true }: {
  tournament: JoinInfoTournament
  /** false si el nombre ya es el título de la página (torneo donde inscribe el comité). */
  conNombre?: boolean
}) {
  const cancha = tournament.courses?.nombre || tournament.course_name
  return (
    <div
      style={{
        background: 'var(--surface-soft)',
        border: '1px solid var(--surface-border)',
        borderRadius: '14px',
        padding: '24px',
        marginBottom: '20px',
      }}
    >
      <div style={{ fontSize: '11px', color: 'var(--text-2)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '12px' }}>
        Torneo
      </div>
      {conNombre && (
        <div style={{ fontFamily: '"Playfair Display", serif', fontSize: '20px', color: 'var(--text)', fontWeight: 700, marginBottom: '16px' }}>
          {tournament.name}
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        {cancha && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Flag size={14} strokeWidth={1.5} style={{ display: 'inline', verticalAlign: 'middle' }} />
            <span style={{ fontSize: '14px', color: 'var(--text-2)' }}>
              {/* «C.G. Los Leones - Los Leones (VARONES)» → «Los Leones» (la limpieza del selector de canchas). */}
              {cleanCourseName(cancha).displayName}
              {tournament.courses?.ciudad && `, ${tournament.courses.ciudad}`}
            </span>
          </div>
        )}
        {tournament.date_start && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Calendar size={14} style={{ display: 'inline', verticalAlign: 'middle' }} />
            <span style={{ fontSize: '14px', color: 'var(--text-2)' }}>{formatDate(tournament.date_start)}</span>
          </div>
        )}
        {(tournament.formato_juego || tournament.format) && (
          // Sin ícono (la figura caminando no decía nada del formato): alineado con el texto de las líneas de arriba.
          <div style={{ paddingLeft: '22px' }}>
            <span style={{ fontSize: '14px', color: 'var(--text-2)' }}>{formatLabel(resolveFormatoJuego(tournament))}</span>
          </div>
        )}
      </div>
    </div>
  )
}
