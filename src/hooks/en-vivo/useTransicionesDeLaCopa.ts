'use client'

// Las transiciones de la copa Ryder en el en vivo (diseño cerrado 10-dic): qué foto se muestra, qué destella, qué
// tira sale, el GWI de ahora y el de antes, y la celebración de la copa (una sola vez por sesión, nunca al abrir con
// la copa ya decidida, nunca con movimiento reducido). Todo es presentación: lo que se calcule mal o lance acá deja
// la tabla igual (transicionDeLaCopa y gwiDeLaCopaEnVivo nunca lanzan).
//
// Fuera del en vivo (`enVivo` false: portada, copa cerrada) devuelve la copa tal cual, sin animar ni GWI.

import { useMemo, useState } from 'react'
import type { CopaEnVivo } from '@/lib/data/tournaments/copa'
import type { LadoDeCopa } from '@/golf/formats/copa-match-play'
import { INTERVALO_TORNEO_S } from '@/app/torneo/[slug]/en-vivo/use-live-scores'
import {
  copaDecidida, gwiDeLaCopaEnVivo, huellaDeLaCopa, SIN_TRANSICION, transicionDeLaCopa,
} from '@/app/torneo/[slug]/en-vivo/formats/transiciones-de-la-copa'
import { useActualizacionEnVivo } from './useActualizacionEnVivo'
import { useMovimientoReducido } from './useMovimientoReducido'

export interface CelebracionEnCurso { resultado: LadoDeCopa | 'empate'; version: number }

export function useTransicionesDeLaCopa(copa: CopaEnVivo, enVivo: boolean) {
  const reducido = useMovimientoReducido()
  const { actual, anterior, animar, version } = useActualizacionEnVivo(copa, huellaDeLaCopa, {
    intervaloMs: INTERVALO_TORNEO_S * 1000, habilitado: enVivo,
  })
  const transicion = useMemo(() => (animar && anterior ? transicionDeLaCopa(anterior, actual) : SIN_TRANSICION), [animar, anterior, actual])
  const gwi = useMemo(() => (enVivo ? gwiDeLaCopaEnVivo(actual) : null), [enVivo, actual])
  const gwiAnterior = useMemo(() => (enVivo && anterior ? gwiDeLaCopaEnVivo(anterior) : null), [enVivo, anterior])

  // La copa se celebra una vez por sesión: la primera actualización que la decide en vivo. Se guarda al renderizar
  // (el patrón de React para derivar de la actualización anterior; converge porque `yaCelebrada` corta).
  const [yaCelebrada, setYaCelebrada] = useState(false)
  const [celebracion, setCelebracion] = useState<CelebracionEnCurso | null>(null)
  if (transicion.copa && !yaCelebrada) {
    setYaCelebrada(true)
    if (!reducido) setCelebracion({ resultado: transicion.copa, version })
  }

  return {
    /** La foto de la copa que se muestra (la última con cambios). */
    copa: actual,
    version,
    transicion,
    gwi,
    gwiAnterior,
    /** Resultado de la copa ya decidida (oficial o virtual): reemplaza al GWI por la franja. */
    decidida: enVivo ? copaDecidida(actual) : null,
    celebracion,
    terminarCelebracion: () => setCelebracion(null),
  }
}
