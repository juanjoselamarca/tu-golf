import Link from 'next/link'
import { buttonClassName } from '@/components/ui/button-classes'
import { AvisoInscripcion } from './AvisoInscripcion'

export const COPY_INSCRIBE_EL_COMITE = 'Te inscribe el comité'
export const COPY_INSCRIBE_EL_COMITE_DETALLE = 'En este torneo no te inscribes tú. Si juegas, ya estás en la lista del comité.'
export const COPY_VER_EL_EVENTO = 'Ver el evento'
export const COPY_VER_EL_TORNEO = 'Ver el torneo'
export const COPY_SIN_LECTURA_DEL_COMITE = 'No pudimos cargar la inscripción'
export const COPY_SIN_LECTURA_DEL_COMITE_DETALLE = 'Revisa tu conexión e intenta de nuevo.'

/**
 * /unirse de un torneo de un evento de dos formatos (LB Open): ahí inscribe el comité (`inscribeElComite`). En vez del
 * formulario, se dice y se lleva a la portada del evento (o a la ficha del torneo si la portada aún no es pública).
 */
export function AvisoInscribeElComite({ slug, portada, sinLectura = false, onReintentar }: {
  slug: string
  portada: string | null
  /** No se pudo leer si el torneo es de un evento: no se afirma «te inscribe el comité», se pide reintentar. */
  sinLectura?: boolean
  onReintentar: () => void
}) {
  if (sinLectura) {
    return (
      <div data-testid="unirse-comite-sin-lectura">
        <AvisoInscripcion titulo={COPY_SIN_LECTURA_DEL_COMITE} detalle={COPY_SIN_LECTURA_DEL_COMITE_DETALLE}>
          <button type="button" onClick={onReintentar} className={buttonClassName({ variant: 'commit', size: 'lg', fullWidth: true })}>
            Reintentar
          </button>
        </AvisoInscripcion>
      </div>
    )
  }
  return (
    <div data-testid="unirse-inscribe-el-comite">
      <AvisoInscripcion titulo={COPY_INSCRIBE_EL_COMITE} detalle={COPY_INSCRIBE_EL_COMITE_DETALLE}>
        <Link href={portada ?? `/torneo/${slug}`} className={buttonClassName({ variant: 'commit', size: 'lg', fullWidth: true })}>
          {portada ? COPY_VER_EL_EVENTO : COPY_VER_EL_TORNEO}
        </Link>
      </AvisoInscripcion>
    </div>
  )
}
