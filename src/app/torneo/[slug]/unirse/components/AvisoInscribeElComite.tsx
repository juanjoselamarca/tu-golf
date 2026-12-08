import Link from 'next/link'
import { buttonClassName } from '@/components/ui/button-classes'
import { AvisoInscripcion } from './AvisoInscripcion'

export const COPY_INSCRIBE_EL_COMITE = 'Te inscribe el comité'
export const COPY_INSCRIBE_EL_COMITE_DETALLE = 'En este torneo no te inscribes tú. Si juegas, ya estás en la lista del comité.'
export const COPY_VER_EL_EVENTO = 'Ver el evento'
export const COPY_VER_EL_TORNEO = 'Ver el torneo'

/**
 * /unirse de un torneo de un evento de dos formatos (LB Open): ahí inscribe el comité (`inscribeElComite`). En vez del
 * formulario, se dice y se lleva a la portada del evento (o a la ficha del torneo si la portada aún no es pública).
 */
export function AvisoInscribeElComite({ slug, portada }: { slug: string; portada: string | null }) {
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
