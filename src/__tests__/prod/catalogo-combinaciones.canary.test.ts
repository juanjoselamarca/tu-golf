// Canario del catálogo de canchas: corre contra la BD REAL y falla si una combinación FedeGolf tiene un nueve que no
// calza con sus otras apariciones (otro par hoyo a hoyo, u otro orden de SI dentro del mismo género).
//
// Por qué existe: «C.G. Rocas De Santo Domingo - Blanca - Azul (DAMAS)» tenía los 18 hoyos de Roja + Blanca y
// «C.G. Las Brisas De Santo Domingo - Norte - Este (DAMAS)» el SI del nueve Sur en su vuelta (auditoría del
// 18-dic-2026, corregidas por la migración 20261218183000). Crear torneo v4 ofrece combinar nueves eligiendo esas
// fichas: una mal cargada juega otro par o reparte otros golpes sin que nadie lo note.
//
// La regla vive en src/golf/courses/combinaciones-coherentes.ts (con sus tests). Solo lo corren
// `.github/workflows/prod-canarios.yml` y `migraciones-prod.yml` (VITEST_PROD=1). Read-only.

import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { nuevesQueNoCalzan, type FichaParaAuditar } from '@/golf/courses/combinaciones-coherentes'
import { paginar } from './paginar'

const supabaseUrl = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY

/**
 * DEUDA CONOCIDA — Marbella C.C. (club 20): diferencias de orden de SI sin mayoría (cada nueve aparece 2 veces), así
 * que no se sabe cuál de las dos fichas es la buena sin la tarjeta del club. Marbella no se ofrece para combinar
 * (sus nombres no arman juego limpio: «Pacifico Norte - Sur»), y sus 4 fichas no tenían torneos al 18-dic-2026.
 * Esta lista SÓLO puede achicarse: se borra la entrada en el mismo PR que corrija el dato.
 */
const DEUDA_CONOCIDA: Record<string, string> = {
  '97e3e0b6-1674-465d-b846-c040c708ad27': 'Marbella C.C. - Andes Pro - Pacifico Norte (VARONES): SI de Pacifico Norte',
  'e8d35584-d229-4ca6-b568-3d420f21cece': 'Marbella C.C. - Pacifico Norte - Sur (VARONES): SI de Pacifico Norte',
  '4d4ed37f-59b1-4715-9359-5c54be5ef3eb': 'Marbella C.C. - Andes Pro - Pacifico Norte (DAMAS): SI de Andes Pro',
  '9569be55-be99-4350-a795-d8de34aa52db': 'Marbella C.C. - Pacifico Sur - Andes Pro (DAMAS): SI de Andes Pro',
}

/** Piso de cardinalidad: menos que esto es una lectura rota, no un catálogo sano (132 fichas FedeGolf, dic-2026). */
const MINIMO_FICHAS = 100

describe('canario de catálogo — los nueves de cada combinación calzan', () => {
  if (!supabaseUrl || !supabaseKey) {
    it.skip('skipped: sin credenciales de Supabase', () => {})
    return
  }
  const supabase = createClient(supabaseUrl, supabaseKey)

  it('ninguna combinación FedeGolf activa tiene un nueve de otro lado, fuera de la deuda conocida', async () => {
    const [fichas, hoyos] = await Promise.all([
      paginar<{ id: string; nombre: string; fedegolf_club_id: number }>('courses', (desde, hasta) =>
        supabase
          .from('courses')
          .select('id, nombre, fedegolf_club_id')
          .eq('fuente', 'fedegolf')
          .eq('activa', true)
          .is('parent_id', null)
          .not('fedegolf_club_id', 'is', null)
          .order('id')
          .range(desde, hasta),
      ),
      paginar<{ course_id: string; numero: number; par: number; stroke_index: number | null }>('course_holes', (desde, hasta) =>
        supabase.from('course_holes').select('course_id, numero, par, stroke_index').order('id').range(desde, hasta),
      ),
    ])
    expect(fichas.length).toBeGreaterThanOrEqual(MINIMO_FICHAS)

    const hoyosPorFicha = new Map<string, FichaParaAuditar['hoyos'][number][]>()
    for (const h of hoyos) {
      const lista = hoyosPorFicha.get(h.course_id) ?? []
      lista.push({ numero: h.numero, par: h.par, strokeIndex: h.stroke_index })
      hoyosPorFicha.set(h.course_id, lista)
    }
    const hallazgos = nuevesQueNoCalzan(
      fichas.map((f) => ({ id: f.id, nombre: f.nombre, fedegolfClubId: f.fedegolf_club_id, hoyos: hoyosPorFicha.get(f.id) ?? [] })),
    )

    const nuevos = hallazgos.filter((h) => !DEUDA_CONOCIDA[h.fichaId])
    expect(
      nuevos.map((h) => `${h.ficha} (${h.fichaId}): ${h.nueve} de ${h.posicion}, ${h.que} ${h.tiene} en vez de ${h.esperado}`),
      'combinaciones con un nueve que no calza: corregir con migración (ver 20261218183000) o, si no hay cómo saber cuál es la buena, agregarlas a DEUDA_CONOCIDA con el porqué',
    ).toEqual([])

    // La deuda solo se achica: si una ficha de la lista ya calza, hay que borrarla de acá.
    const conDeuda = new Set(hallazgos.map((h) => h.fichaId))
    expect(Object.keys(DEUDA_CONOCIDA).filter((id) => !conDeuda.has(id)), 'fichas que ya calzan: sacarlas de DEUDA_CONOCIDA').toEqual([])
  })
})
