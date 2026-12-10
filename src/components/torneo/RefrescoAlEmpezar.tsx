'use client'
// src/components/torneo/RefrescoAlEmpezar.tsx
//
// Un torneo «por jugar» de la portada sin marcador (Padre-Hijo): no muestra nada, pero consulta el en vivo como la copa
// por iniciar (`useEnVivoDeLaPortada` con `antes`) y, apenas el torneo empieza, recarga la portada (`router.refresh`)
// para que su tarjeta pase a «en juego». Sin esto solo la copa disparaba la recarga (Fable 10-dic, 3ª vuelta).
import { useEnVivoDeLaPortada } from '@/hooks/useEnVivoDeLaPortada'

export function RefrescoAlEmpezar({ slug }: { slug: string }) {
  useEnVivoDeLaPortada(slug, { antes: true })
  return null
}
