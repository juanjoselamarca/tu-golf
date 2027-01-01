// La foto de la ronda, arriba de su página: la misma de la imagen que se comparte y de la vista previa del link.
import Image from 'next/image'
import { fotoDeLaRonda } from '@/lib/share-card/foto'

export function FotoDeLaRonda({ codigo }: { codigo: string }) {
  const { src, encuadre } = fotoDeLaRonda(codigo)
  return (
    <div style={{ position: 'relative', height: 'clamp(150px, 24vw, 260px)', background: 'var(--bg-deep)' }}>
      <Image src={src} alt="" fill preload sizes="100vw" style={{ objectFit: 'cover', objectPosition: `${encuadre.x * 100}% ${encuadre.y * 100}%` }} />
    </div>
  )
}
