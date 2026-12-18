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
import { combinacionesIncompletas, contraLaDeuda, esFichaAuditable, nuevesQueNoCalzan, type FichaParaAuditar, type FilaDeCatalogoParaAuditar } from '@/golf/courses/combinaciones-coherentes'
import { paginar } from './paginar'

const supabaseUrl = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY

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
      // Solo `fuente` en SQL (para no traer el catálogo entero); el resto lo decide esFichaAuditable, el mismo
      // predicado que el test del seed.
      paginar<FilaDeCatalogoParaAuditar & { id: string; nombre: string }>('courses', (desde, hasta) =>
        supabase
          .from('courses')
          .select('id, nombre, fuente, activa, parent_id, fedegolf_club_id')
          .eq('fuente', 'fedegolf')
          .order('id')
          .range(desde, hasta),
      ).then((filas) => filas.filter(esFichaAuditable)),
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
    const auditables = fichas.map((f) => ({ id: f.id, nombre: f.nombre, fedegolfClubId: f.fedegolf_club_id, hoyos: hoyosPorFicha.get(f.id) ?? [] }))
    // Las que el guard de nueves salta (≠18 hoyos, SI nulo o repetido, par vacío): ninguna, o pasarían calladas.
    expect(combinacionesIncompletas(auditables).map((f) => `${f.ficha} (${f.fichaId}): ${f.motivo}`)).toEqual([])
    const hallazgos = nuevesQueNoCalzan(auditables)

    const { nuevos, saldadas } = contraLaDeuda(hallazgos)
    expect(
      nuevos.map((h) => `${h.ficha} (${h.fichaId}): ${h.nueve} de ${h.posicion}, ${h.que} ${h.tiene} en vez de ${h.esperado}`),
      'combinaciones con un nueve que no calza: corregir con migración (ver 20261218183000) o, si no hay cómo saber cuál es la buena, agregarlas a DEUDA_CONOCIDA_DE_COMBINACIONES con el porqué',
    ).toEqual([])

    // La deuda solo se achica: si un hallazgo de la lista ya no aparece, hay que borrarlo de allá.
    expect(saldadas, 'deuda que ya calza: sacarla de DEUDA_CONOCIDA_DE_COMBINACIONES').toEqual([])
  })
})
