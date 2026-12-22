import { describe, it, expect } from 'vitest'
import { combinacionesIncompletas, contraLaDeuda, DEUDA_CONOCIDA_DE_COMBINACIONES, esFichaAuditable, nuevesQueNoCalzan, type FichaParaAuditar, type NueveQueNoCalza } from './combinaciones-coherentes'

// Los tres nueves de C.G. Rocas De Santo Domingo (club FedeGolf 17), con el SI de ida (de vuelta es +1), tal como
// están en el catálogo (lectura de prod, 18-dic-2026).
const ROCAS = 17
const NUEVE = {
  Azul: { par: '454345434', si: [3, 7, 17, 13, 11, 5, 1, 15, 9] },
  Blanca: { par: '443544435', si: [3, 13, 15, 9, 1, 11, 5, 17, 7] },
  Roja: { par: '445443534', si: [13, 9, 5, 11, 1, 17, 7, 15, 3] },
} as const
type Nueve = keyof typeof NUEVE

function ficha(ida: Nueve, vuelta: Nueve, genero: 'VARONES' | 'DAMAS', hoyosDe: [Nueve, Nueve] = [ida, vuelta]): FichaParaAuditar {
  const [a, b] = hoyosDe
  const hoyos = [
    ...[...NUEVE[a].par].map((p, i) => ({ numero: i + 1, par: Number(p), strokeIndex: NUEVE[a].si[i] })),
    ...[...NUEVE[b].par].map((p, i) => ({ numero: i + 10, par: Number(p), strokeIndex: NUEVE[b].si[i] + 1 })),
  ]
  return { id: `${ida}-${vuelta}-${genero}`, nombre: `C.G. Rocas De Santo Domingo - ${ida} - ${vuelta} (${genero})`, fedegolfClubId: ROCAS, hoyos }
}

const COMBOS: [Nueve, Nueve][] = [['Azul', 'Blanca'], ['Azul', 'Roja'], ['Blanca', 'Azul'], ['Blanca', 'Roja'], ['Roja', 'Azul'], ['Roja', 'Blanca']]
const rocas = (genero: 'VARONES' | 'DAMAS') => COMBOS.map(([i, v]) => ficha(i, v, genero))

describe('nuevesQueNoCalzan', () => {
  it('Rocas bien cargada: nada que informar', () => {
    expect(nuevesQueNoCalzan([...rocas('VARONES'), ...rocas('DAMAS')])).toEqual([])
  })

  it('caza la ficha de damas «Blanca - Azul» con los hoyos de Roja + Blanca (el error real de prod)', () => {
    const damas = rocas('DAMAS').map((f) => (f.id === 'Blanca-Azul-DAMAS' ? ficha('Blanca', 'Azul', 'DAMAS', ['Roja', 'Blanca']) : f))
    const hallazgos = nuevesQueNoCalzan([...rocas('VARONES'), ...damas])
    expect(hallazgos.map((h) => [h.fichaId, h.nueve, h.posicion, h.que]).sort()).toEqual([
      ['Blanca-Azul-DAMAS', 'Azul', 'vuelta', 'par'],
      ['Blanca-Azul-DAMAS', 'Blanca', 'ida', 'par'],
    ])
    expect(hallazgos.find((h) => h.nueve === 'Blanca')).toMatchObject({ tiene: NUEVE.Roja.par, esperado: NUEVE.Blanca.par })
  })

  it('caza un nueve con el par bien y el SI de otro nueve (Brisas «Norte - Este» damas)', () => {
    const mal = ficha('Roja', 'Azul', 'DAMAS')
    // Mismo par de Azul, pero el orden del SI de Blanca.
    mal.hoyos = mal.hoyos.map((h) => (h.numero > 9 ? { ...h, strokeIndex: NUEVE.Blanca.si[h.numero - 10] + 1 } : h))
    const damas = rocas('DAMAS').map((f) => (f.id === mal.id ? mal : f))
    const hallazgos = nuevesQueNoCalzan([...rocas('VARONES'), ...damas])
    expect(hallazgos).toHaveLength(1)
    expect(hallazgos[0]).toMatchObject({ fichaId: 'Roja-Azul-DAMAS', nueve: 'Azul', posicion: 'vuelta', que: 'orden del SI' })
  })

  it('dos nueves distintos con el mismo par no se confunden: los compara por nombre', () => {
    // Brisas: Norte y Sur tienen los dos 444354354, con otro orden de SI. Cada uno coherente consigo mismo: nada.
    const sur = { par: '444354354', si: [15, 1, 5, 11, 9, 13, 17, 3, 7] }
    const norte = { par: '444354354', si: [15, 13, 3, 11, 9, 1, 17, 7, 5] }
    const brisas = (ida: typeof sur, vuelta: typeof sur, n: string): FichaParaAuditar => ({
      id: n,
      nombre: `C.G. Las Brisas De Santo Domingo - ${n} (VARONES)`,
      fedegolfClubId: 16,
      hoyos: [...[...ida.par].map((p, i) => ({ numero: i + 1, par: +p, strokeIndex: ida.si[i] })), ...[...vuelta.par].map((p, i) => ({ numero: i + 10, par: +p, strokeIndex: vuelta.si[i] + 1 }))],
    })
    expect(nuevesQueNoCalzan([brisas(norte, sur, 'Norte - Sur'), brisas(sur, norte, 'Sur - Norte')])).toEqual([])
  })

  it('el orden del SI de damas puede ser otro que el de varones: no es un hallazgo', () => {
    const damas = rocas('DAMAS').map((f) => ({ ...f, hoyos: f.hoyos.map((h) => ({ ...h, strokeIndex: h.numero <= 9 ? 19 - (h.strokeIndex! + 1) : 19 - (h.strokeIndex! - 1) })) }))
    expect(nuevesQueNoCalzan([...rocas('VARONES'), ...damas])).toEqual([])
  })

  it('con dos apariciones que no coinciden informa las dos (no adivina cuál es la buena)', () => {
    const otra = ficha('Azul', 'Roja', 'DAMAS')
    otra.hoyos = otra.hoyos.map((h) => (h.numero <= 9 ? { ...h, strokeIndex: NUEVE.Blanca.si[h.numero - 1] } : h))
    const hallazgos = nuevesQueNoCalzan([ficha('Azul', 'Blanca', 'DAMAS'), otra])
    expect(hallazgos.map((h) => h.fichaId).sort()).toEqual(['Azul-Blanca-DAMAS', 'Azul-Roja-DAMAS'])
  })

  it('ignora fichas sin 18 hoyos y canchas enteras', () => {
    const corta = { ...ficha('Azul', 'Blanca', 'DAMAS', ['Roja', 'Roja']), hoyos: [] }
    const entera: FichaParaAuditar = { id: 'antigua', nombre: 'C.G. Rocas De Santo Domingo - Antigua (VARONES)', fedegolfClubId: ROCAS, hoyos: ficha('Roja', 'Azul', 'VARONES').hoyos }
    expect(nuevesQueNoCalzan([...rocas('DAMAS'), corta, entera])).toEqual([])
  })
})

describe('contraLaDeuda — la deuda conocida es por ficha, nueve y qué no calza', () => {
  const MARBELLA = '97e3e0b6-1674-465d-b846-c040c708ad27'
  const hallazgo = (nueve: string, que: NueveQueNoCalza['que']): NueveQueNoCalza => ({
    fichaId: MARBELLA, ficha: 'Marbella C.C. - Andes Pro - Pacifico Norte (VARONES)', nueve, posicion: 'vuelta', que, tiene: 'x', esperado: 'y',
  })
  const deuda = { [`${MARBELLA}|Pacifico Norte|orden del SI`]: 'Marbella' }

  it('el hallazgo conocido no es nuevo', () => {
    expect(contraLaDeuda([hallazgo('Pacifico Norte', 'orden del SI')], deuda)).toEqual({ nuevos: [], saldadas: [] })
  })

  it('otro hallazgo en la MISMA ficha de Marbella sí dispara: otro nueve, o el par del mismo nueve', () => {
    const otroNueve = hallazgo('Andes Pro', 'orden del SI')
    const par = hallazgo('Pacifico Norte', 'par')
    expect(contraLaDeuda([hallazgo('Pacifico Norte', 'orden del SI'), otroNueve, par], deuda).nuevos).toEqual([otroNueve, par])
  })

  it('una deuda que ya no aparece queda como saldada (hay que sacarla de la lista)', () => {
    expect(contraLaDeuda([], deuda).saldadas).toEqual([`${MARBELLA}|Pacifico Norte|orden del SI`])
  })

  it('la lista real tiene claves con el formato de claveDeDeuda', () => {
    for (const k of Object.keys(DEUDA_CONOCIDA_DE_COMBINACIONES)) expect(k).toMatch(/^[0-9a-f-]{36}\|[^|]+\|(par|orden del SI)$/)
  })
})

describe('combinacionesIncompletas — lo que nuevesQueNoCalzan no puede auditar', () => {
  const sana = ficha('Roja', 'Azul', 'VARONES')
  const con = (cambio: (h: FichaParaAuditar['hoyos'][number][]) => FichaParaAuditar['hoyos'][number][]): FichaParaAuditar => ({ ...sana, hoyos: cambio([...sana.hoyos]) })

  it('una combinación completa no aparece', () => {
    expect(combinacionesIncompletas([sana])).toEqual([])
  })

  it('con 17 hoyos, un SI nulo, un SI repetido o un par vacío, sí (y el guard de nueves la saltaría)', () => {
    const corta = con((h) => h.slice(0, 17))
    const siNulo = con((h) => h.map((x) => (x.numero === 4 ? { ...x, strokeIndex: null } : x)))
    const siRepetido = con((h) => h.map((x) => (x.numero === 4 ? { ...x, strokeIndex: h[0].strokeIndex } : x)))
    const sinPar = con((h) => h.map((x) => (x.numero === 4 ? { ...x, par: 0 } : x)))
    expect(nuevesQueNoCalzan([corta, ...rocas('VARONES').slice(1)]).map((x) => x.fichaId)).not.toContain(corta.id)
    expect(combinacionesIncompletas([corta, siNulo, siRepetido, sinPar]).map((x) => x.motivo)).toEqual([
      expect.stringContaining('en vez de 1 a 18'),
      'el SI no es permutación de 1 a 18',
      'el SI no es permutación de 1 a 18',
      'un hoyo sin par válido',
    ])
  })

  it('una cancha entera (no combinación) no se mira acá', () => {
    expect(combinacionesIncompletas([{ ...sana, id: 'antigua', nombre: 'C.G. Rocas De Santo Domingo - Antigua (VARONES)', hoyos: [] }])).toEqual([])
  })
})

describe('esFichaAuditable — el universo del canario y del seed', () => {
  const base = { fuente: 'fedegolf', activa: true, parent_id: null, fedegolf_club_id: 17 }
  it('FedeGolf activa, sin padre y con club: sí; cualquier otra cosa: no (activa null tampoco)', () => {
    expect(esFichaAuditable(base)).toBe(true)
    expect(esFichaAuditable({ ...base, activa: null })).toBe(false)
    expect(esFichaAuditable({ ...base, activa: false })).toBe(false)
    expect(esFichaAuditable({ ...base, fuente: 'manual' })).toBe(false)
    expect(esFichaAuditable({ ...base, parent_id: 'p' })).toBe(false)
    expect(esFichaAuditable({ ...base, fedegolf_club_id: null })).toBe(false)
  })
})
