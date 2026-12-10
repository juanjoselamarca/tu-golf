import { describe, it, expect } from 'vitest'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { CLUBES_CON_LOGO, CLUBES_NO_FEDERADOS_CON_LOGO, logoDelClub, rutaDelLogoDelClub } from './logos-de-clubes'
import { clubOficial } from './club-oficial'
import { FEDEGOLF_CLUBES } from './clubes-fedegolf'
import { formaDelClub } from './course-name'

const existe = (ruta: string) => existsSync(join(process.cwd(), 'public', ruta))

describe('logoDelClub', () => {
  it('cada id con logo es un club FedeGolf y tiene su archivo en public/clubes', () => {
    for (const id of CLUBES_CON_LOGO) {
      expect(FEDEGOLF_CLUBES.some((c) => c.id === id), `id ${id}`).toBe(true)
      expect(existe(rutaDelLogoDelClub(id)), `archivo de ${id}`).toBe(true)
    }
  })

  it('cada club no federado con logo tiene su archivo y ningún nombre suyo es un club del catálogo', () => {
    const formasFederadas = new Set(FEDEGOLF_CLUBES.map((c) => formaDelClub(c.nombre)))
    for (const { archivo, nombres } of CLUBES_NO_FEDERADOS_CON_LOGO) {
      expect(existe(rutaDelLogoDelClub(archivo)), `archivo de ${archivo}`).toBe(true)
      for (const n of nombres) {
        expect(formasFederadas.has(formaDelClub(n)), n).toBe(false)
        expect(clubOficial(n).esFederado, n).toBe(false)
      }
    }
  })

  it('resuelve el logo desde el nombre crudo de la cancha, vía el club oficial', () => {
    expect(logoDelClub(clubOficial('Club De Golf Los Leones'))).toBe('/clubes/5.webp')
    expect(logoDelClub(clubOficial('Club De Golf Las Brisas De Santo Domingo ~ Norte-Este'))).toBe('/clubes/16.webp')
    expect(logoDelClub(clubOficial('Cancha rara', { clubIdFedegolf: 4 }))).toBe('/clubes/4.webp')
  })

  it('federados nuevos: los nombres con que llegan en prod (historial y rondas libres)', () => {
    // Hacienda Chicureo C.G. (id 9)
    for (const n of ['Hacienda Chicureo', 'Hacienda Chicureo Golf Club', 'Hacienda Chicureo C.G. - Hacienda Chicureo (VARONES)']) {
      expect(logoDelClub(clubOficial(n)), n).toBe('/clubes/9.webp')
    }
    // C.G. Rocas De Santo Domingo (id 17)
    for (const n of [
      'Club de Golf Rocas de Santo Domingo',
      'Club De Golf Rocas De Santo Domingo ~ Cancha Roja/Cancha Azul',
      'C.G. Rocas De Santo Domingo - Azul - Roja (VARONES)',
    ]) {
      expect(logoDelClub(clubOficial(n)), n).toBe('/clubes/17.webp')
    }
    // C.G. Papudo (id 25)
    for (const n of ['Club De Golf Papudo', 'Club de Golf Papudo', 'C.G. Papudo']) {
      expect(logoDelClub(clubOficial(n)), n).toBe('/clubes/25.webp')
    }
    expect(logoDelClub(clubOficial('Cancha rara', { clubIdFedegolf: 17 }))).toBe('/clubes/17.webp')
  })

  it('no federados: los nombres reales de prod, también con recorrido o marcador de género', () => {
    expect(logoDelClub(clubOficial('Country Club La Planicie'))).toBe('/clubes/la-planicie.webp')
    expect(logoDelClub(clubOficial('La Planicie Golf Club'))).toBe('/clubes/la-planicie.webp')
    expect(logoDelClub(clubOficial('Los Inkas Golf Club'))).toBe('/clubes/los-inkas.webp')
    expect(logoDelClub(clubOficial('Lima Golf Club'))).toBe('/clubes/lima-golf-club.webp')
    expect(logoDelClub(clubOficial('Lima Golf Club - Hoyos 1-18'))).toBe('/clubes/lima-golf-club.webp')
    expect(logoDelClub(clubOficial('Los Inkas Golf Club (VARONES)'))).toBe('/clubes/los-inkas.webp')
    // Cancha que se sabe no federada: igual tiene su logo.
    expect(logoDelClub(clubOficial('Los Inkas Golf Club', { noFederada: true }))).toBe('/clubes/los-inkas.webp')
  })

  it('sin logo cargado, nombre ambiguo o dato de prueba: null (se usa el monograma)', () => {
    expect(logoDelClub(clubOficial('C.G. Mapocho'))).toBeNull()
    expect(logoDelClub(clubOficial('Smoke Course'))).toBeNull()
    // «Chicureo» a secas puede ser Las Brisas de Chicureo o Hacienda Chicureo: no se adivina.
    expect(logoDelClub(clubOficial('Chicureo'))).toBeNull()
    expect(logoDelClub(clubOficial('Club de Golf Chicureo'))).toBeNull()
    // Igualdad exacta, nunca subcadena: otro club que contiene el nombre no hereda el logo.
    expect(logoDelClub(clubOficial('Lima Golf Club Norte Grande'))).toBeNull()
    expect(logoDelClub(clubOficial('The Lakes Barceló Golf Course'))).toBeNull()
  })
})
