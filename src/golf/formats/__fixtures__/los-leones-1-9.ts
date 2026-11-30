/**
 * Hoyos 1–9 de Los Leones (course b1b6ba60-18f0-48a8-97c2-ef10e25fbe26), leídos de
 * course_holes en prod el 29-nov-2026. SI crudo del catálogo (escala 18): el motor lo
 * normaliza dentro del nueve → 4, 7, 9, 2, 8, 5, 1, 3, 6.
 *
 * Es el course "C.G. Los Leones - Los Leones (VARONES)". El de DAMAS (348ce623…) trae
 * 1:11 y 5:13, y su ranking es 4, 7, 9, 2, 8, 1, 5, 3, 6: solo cambian el 6.º y el 7.º.
 * El course viejo "Club de Golf Los Leones" (8f64cd3a…, `core/__fixtures__/los-leones.ts`)
 * tiene otro SI.
 */
export const LEONES_1_9 = [
  { numero: 1, par: 4, stroke_index: 13 },
  { numero: 2, par: 4, stroke_index: 7 },
  { numero: 3, par: 3, stroke_index: 15 },
  { numero: 4, par: 5, stroke_index: 1 },
  { numero: 5, par: 4, stroke_index: 11 },
  { numero: 6, par: 3, stroke_index: 17 },
  { numero: 7, par: 4, stroke_index: 3 },
  { numero: 8, par: 4, stroke_index: 9 },
  { numero: 9, par: 5, stroke_index: 5 },
] as const satisfies ReadonlyArray<{ numero: number; par: number; stroke_index: number }>

/** Hoyos 10–18 del mismo course (para countback de una salida por el 10). */
export const LEONES_10_18 = [
  { numero: 10, par: 4, stroke_index: 12 },
  { numero: 11, par: 3, stroke_index: 16 },
  { numero: 12, par: 4, stroke_index: 6 },
  { numero: 13, par: 4, stroke_index: 2 },
  { numero: 14, par: 3, stroke_index: 18 },
  { numero: 15, par: 4, stroke_index: 10 },
  { numero: 16, par: 4, stroke_index: 4 },
  { numero: 17, par: 5, stroke_index: 8 },
  { numero: 18, par: 5, stroke_index: 14 },
] as const satisfies ReadonlyArray<{ numero: number; par: number; stroke_index: number }>
