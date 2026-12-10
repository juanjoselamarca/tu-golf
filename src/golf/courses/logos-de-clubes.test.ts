import { describe, it, expect } from 'vitest'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { CLUBES_CON_LOGO, logoDelClub, rutaDelLogoDelClub } from './logos-de-clubes'
import { clubOficial } from './club-oficial'
import { FEDEGOLF_CLUBES } from './clubes-fedegolf'

describe('logoDelClub', () => {
  it('cada id con logo es un club FedeGolf y tiene su archivo en public/clubes', () => {
    for (const id of CLUBES_CON_LOGO) {
      expect(FEDEGOLF_CLUBES.some((c) => c.id === id), `id ${id}`).toBe(true)
      expect(existsSync(join(process.cwd(), 'public', rutaDelLogoDelClub(id))), `archivo de ${id}`).toBe(true)
    }
  })

  it('resuelve el logo desde el nombre crudo de la cancha, vía el club oficial', () => {
    expect(logoDelClub(clubOficial('Club De Golf Los Leones'))).toBe('/clubes/5.webp')
    expect(logoDelClub(clubOficial('Club De Golf Las Brisas De Santo Domingo ~ Norte-Este'))).toBe('/clubes/16.webp')
    expect(logoDelClub(clubOficial('Cancha rara', { clubIdFedegolf: 4 }))).toBe('/clubes/4.webp')
  })

  it('sin logo cargado o sin club federado: null (se usa el monograma)', () => {
    expect(logoDelClub(clubOficial('C.G. Papudo'))).toBeNull()
    expect(logoDelClub(clubOficial('Smoke Course'))).toBeNull()
  })
})
