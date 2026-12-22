import { describe, it, expect } from 'vitest'
import { SHARE_TAGLINE, BRAND } from './copy'
import {
  buildRoundShare,
  buildResultShare,
  buildTournamentShare,
  buildLiveShare,
  buildOrganizerShare,
  buildFollowTournamentShare,
  buildRoundInviteShare,
  buildTeamScorerShare,
  buildInviteShare,
  buildTorneoDelOrganizadorShare,
  buildInvitacionAlTorneoShare,
} from './payload'

/**
 * Builders de SharePayload (dominio puro del sistema "compartir"). Centralizan el
 * copy con tildes correctas y la tagline única (decisión C del spec), cerrando
 * los bugs de la auditoría: "gano"/"quedo" sin tilde y doble tagline.
 */

describe('copy — constantes de marca', () => {
  it('tagline única (decisión C): "El golf amateur en español"', () => {
    expect(SHARE_TAGLINE).toBe('El golf amateur en español')
  })
  it('marca = Golfers+', () => {
    expect(BRAND).toBe('Golfers+')
  })
})

describe('buildRoundShare — mi ronda (primera persona)', () => {
  const p = buildRoundShare({
    gross: 82,
    vsParLabel: '+10',
    courseName: 'Los Leones',
    url: 'https://golfersplus.vercel.app/tarjeta/abc',
  })
  it('texto en primera persona con gross + vs-par + cancha', () => {
    expect(p.text).toContain('Jugué 82 (+10) en Los Leones')
  })
  it('incluye marca y la url propagada', () => {
    expect(p.text).toContain(BRAND)
    expect(p.url).toBe('https://golfersplus.vercel.app/tarjeta/abc')
  })
  it('propaga la imagen si se entrega', () => {
    const img = { blob: new Blob(['x'], { type: 'image/png' }) }
    const withImg = buildRoundShare({ gross: 80, vsParLabel: 'Par', courseName: 'X', url: 'u', image: img })
    expect(withImg.image).toBe(img)
  })
})

describe('buildResultShare — resultado ronda libre (ganador / empate)', () => {
  it('ganador con tilde correcta ("ganó", NO "gano")', () => {
    const p = buildResultShare({ winnerName: 'Pedro Soto', isTie: false, courseName: 'Sport Francés', scoreText: '74 (+2)', url: 'u' })
    expect(p.text).toContain('Pedro Soto ganó')
    expect(p.text).not.toContain('Pedro Soto gano ')
    expect(p.text).toContain('Sport Francés')
    expect(p.text).toContain('74 (+2)')
  })
  it('empate', () => {
    const p = buildResultShare({ winnerName: null, isTie: true, courseName: 'Los Leones', scoreText: '80', url: 'u' })
    expect(p.text.toLowerCase()).toContain('empate')
  })
})

describe('buildTournamentShare — posición en torneo', () => {
  it('"quedó" con tilde (NO "quedo") + posición y torneo', () => {
    const p = buildTournamentShare({ playerName: 'Ana Díaz', position: 3, tournamentName: 'Copa Verano', gross: 79, url: 'u' })
    expect(p.text).toContain('Ana Díaz quedó #3 en Copa Verano')
    expect(p.text).not.toContain('quedo #')
    expect(p.text).toContain('79')
  })
})

describe('buildLiveShare / buildOrganizerShare / buildInviteShare', () => {
  it('live: invita a seguir la ronda en vivo', () => {
    const p = buildLiveShare({ url: 'https://golfersplus.vercel.app/torneo/x/en-vivo' })
    expect(p.text.toLowerCase()).toContain('en vivo')
    expect(p.url).toContain('en-vivo')
  })
  it('organizer: invita a unirse a jugar', () => {
    const p = buildOrganizerShare({ url: 'https://golfersplus.vercel.app/torneo/x/unirse' })
    expect(p.text.toLowerCase()).toMatch(/únete|unite|sumate|unirse/)
    expect(p.url).toContain('unirse')
  })
  it('seguir un torneo: el mensaje y el título nombran el torneo', () => {
    const p = buildFollowTournamentShare({ tournamentName: 'Copa Verano', url: 'https://golfersplus.vercel.app/torneo/copa' })
    expect(p.title).toBe('Copa Verano')
    expect(p.text).toBe('Copa Verano en vivo en Golfers+. Sigue el torneo o anota tu tarjeta aquí:')
    expect(p.url).toBe('https://golfersplus.vercel.app/torneo/copa')
  })
  it('invitar a una ronda: "Únete a mi ronda"', () => {
    const p = buildRoundInviteShare({ url: 'https://golfersplus.vercel.app/ronda-libre/ABC/score' })
    expect(p.text).toBe('Únete a mi ronda en Golfers+')
    expect(p.url).toContain('/score')
  })
  it('un celular por equipo: "Anota el score de tu equipo"', () => {
    const p = buildTeamScorerShare({ url: 'https://golfersplus.vercel.app/ronda-libre/ABC/score-grupo' })
    expect(p.text).toBe('Anota el score de tu equipo en Golfers+')
    expect(p.url).toContain('/score-grupo')
  })
  it('invite: copy fijo con título y texto', () => {
    const p = buildInviteShare()
    expect(p.title).toContain(BRAND)
    expect(p.text.length).toBeGreaterThan(0)
    expect(p.url).toBeTruthy()
  })
})

describe('buildTorneoDelOrganizadorShare (ícono del panel, barra y tarjeta de invitación)', () => {
  const portada = { slug: 'lb-open', nombre: 'LB Open 2026' }
  const base = { tournamentName: 'Ryder Junior vs Senior', slug: 'lb-ryder' }
  it('borrador: nada que compartir (el link todavía no inscribe)', () => {
    expect(buildTorneoDelOrganizadorShare({ ...base, status: 'draft' })).toBeNull()
  })
  it('inscripciones abiertas: el link de inscripción; con portada, la portada', () => {
    const abierto = buildTorneoDelOrganizadorShare({ ...base, status: 'open' })
    expect(abierto?.url).toMatch(/\/torneo\/lb-ryder\/unirse$/)
    expect(abierto?.text).toBe(`Te invito al torneo Ryder Junior vs Senior en ${BRAND}. Inscríbete acá:`)
    expect(buildTorneoDelOrganizadorShare({ ...base, status: 'open', portada })?.url).toMatch(/\/evento\/lb-open$/)
    // La tarjeta de invitación y la barra usan el mismo builder.
    expect(buildInvitacionAlTorneoShare({ ...base, portada })).toEqual(buildTorneoDelOrganizadorShare({ ...base, status: 'open', portada }))
  })
  it('en juego: seguirlo (o la portada del evento)', () => {
    expect(buildTorneoDelOrganizadorShare({ ...base, status: 'in_progress' })?.url).toMatch(/\/torneo\/lb-ryder$/)
    expect(buildTorneoDelOrganizadorShare({ ...base, status: 'in_progress', portada })?.url).toMatch(/\/evento\/lb-open$/)
  })
  it('cerrado: el resultado de ESTE torneo, aunque haya portada', () => {
    for (const status of ['closed', 'published']) {
      const p = buildTorneoDelOrganizadorShare({ ...base, status, portada })
      expect(p?.url).toMatch(/\/torneo\/lb-ryder$/)
      expect(p?.text).toBe(`Así terminó Ryder Junior vs Senior en ${BRAND}. Mira los resultados:`)
    }
  })
})
