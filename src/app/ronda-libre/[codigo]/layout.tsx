import type { Metadata } from 'next'
import { createClient } from '@/utils/supabase/server'
import { loadRondaMetadata } from '@/lib/data/ronda-metadata'
import { VISTA_PREVIA, vistaPreviaDeLaFoto } from '@/lib/eventos/galeria-de-portada'
import { textoDeLaVistaPrevia } from '@/lib/ronda/vista-previa'
import { fotoDeLaRonda } from '@/lib/share-card/foto'
import { SITE_URL } from '@/lib/site-url'

export async function generateMetadata(props: { params: Promise<{ codigo: string }> }): Promise<Metadata> {
  const { codigo } = await props.params
  const bundle = await loadRondaMetadata(codigo, await createClient())
  const { titulo, descripcion } = bundle
    ? textoDeLaVistaPrevia(bundle)
    : { titulo: 'Ronda en vivo', descripcion: 'Sigue una ronda de golf en tiempo real en Golfers+.' }

  const foto = fotoDeLaRonda(codigo)
  const images = [{ url: `${SITE_URL}${vistaPreviaDeLaFoto(foto)}`, width: VISTA_PREVIA.ancho, height: VISTA_PREVIA.alto, alt: foto.descripcion }]
  return {
    title: `${titulo} — Golfers+`,
    description: descripcion,
    openGraph: { title: titulo, description: descripcion, siteName: 'Golfers+', locale: 'es_CL', type: 'website', images },
    twitter: { card: 'summary_large_image', title: titulo, description: descripcion, images },
  }
}

export default function RondaLibreCodigoLayout({ children }: { children: React.ReactNode }) {
  return children
}
