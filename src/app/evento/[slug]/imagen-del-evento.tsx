// Imagen de la vista previa de WhatsApp / redes de la portada del evento (1200×630): sello dorado, nombre del evento y
// «cancha · día» sobre el navy de la marca. Sin «EN VIVO» ni nada que dependa del estado: WhatsApp guarda la vista
// previa en caché y la mostraría igual antes y después del torneo (DESIGN.md §3: --bg #070d18, --brand #C4992A). Sin emoji ni foto (satori no
// lee webp). La comparten opengraph-image y twitter-image. Si la portada no es pública, la imagen genérica de la marca.
import { ImageResponse } from 'next/og'
import { createClient } from '@/utils/supabase/server'
import { fetchPortadaPorSlug } from '@/lib/data/torneos-dos-formatos'
import { lineaDelEvento, textoDeLaLinea } from '@/lib/torneo/linea-del-evento'
import { captureError } from '@/lib/error-tracking'

/** 1200×630: el tamaño de la tarjeta grande de WhatsApp y redes (opengraph-image y twitter-image lo repiten literal). */
export const TAMANO_IMAGEN_DEL_EVENTO = { width: 1200, height: 630 }

const NAVY = '#070d18'
const ORO = '#C4992A'

export async function imagenDelEvento(slug: string): Promise<ImageResponse> {
  let nombre = 'Golfers+'
  let linea = ''
  try {
    const evento = await fetchPortadaPorSlug(await createClient(), slug)
    if (evento) {
      nombre = evento.nombre
      linea = textoDeLaLinea(lineaDelEvento(evento))
    }
  } catch (err) {
    // La vista previa nunca rompe el link: sale la imagen de la marca y se reporta.
    void captureError(err, { context: 'evento.opengraph-image', level: 'warning', meta: { slug } })
  }
  const largo = nombre.length
  const tamanoNombre = largo > 40 ? 64 : largo > 24 ? 80 : 96

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between',
          padding: '72px 80px', background: NAVY, color: '#ffffff',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '28px' }}>
          {/* El sello del evento (bandera en el green), como en la portada. */}
          <div
            style={{
              width: '120px', height: '120px', borderRadius: '60px', border: `4px solid ${ORO}`, display: 'flex',
              alignItems: 'center', justifyContent: 'center',
            }}
          >
            <svg width="66" height="66" viewBox="0 0 24 24">
              <path d="M10 20V3" stroke={ORO} strokeWidth="1.75" strokeLinecap="round" />
              <path d="M10.5 3.5 19 7l-8.5 3.5z" fill={ORO} />
              <ellipse cx="11" cy="20.5" rx="7" ry="1.8" fill="none" stroke={ORO} strokeWidth="1.5" />
            </svg>
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div style={{ display: 'flex', fontSize: `${tamanoNombre}px`, fontWeight: 700, lineHeight: 1.1 }}>{nombre}</div>
          {linea ? <div style={{ display: 'flex', fontSize: '40px', color: '#E4E7EC' }}>{linea}</div> : null}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', fontSize: '36px', fontWeight: 700 }}>
          Golfers<span style={{ color: ORO }}>+</span>
        </div>
      </div>
    ),
    TAMANO_IMAGEN_DEL_EVENTO,
  )
}
