import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/error-tracking', () => ({
  captureError: vi.fn().mockResolvedValue(undefined),
}))

import { captureError } from '@/lib/error-tracking'
import {
  copaPorIniciar,
  FORMATS,
  KNOWN_FORMAT_KEYS,
  TEAM_FORMAT_KEYS,
  SHARED_BALL_FORMAT_KEYS,
  isTeamFormat,
  isSharedBallFormat,
  isMatchPlayFormat,
  seJuegaComoCopa,
  isStablefordFormat,
  resolveFormatoJuego,
  getFormat,
  getFormatStrict,
} from './index'

const captureErrorMock = vi.mocked(captureError)

describe('FORMATS registry — canario de los 6 formatos soportados', () => {
  it('expone exactamente las 6 claves canónicas en el orden esperado', () => {
    expect(KNOWN_FORMAT_KEYS).toEqual([
      'stroke_play',
      'stableford',
      'match_play',
      'best_ball',
      'scramble',
      'foursome',
    ])
  })

  it.each(['stroke_play', 'stableford', 'match_play', 'best_ball', 'scramble', 'foursome'])(
    'cada formato registrado expone name + description + category válidos (%s)',
    (key) => {
      const fmt = FORMATS[key]
      expect(fmt).toBeDefined()
      expect(fmt.name.length).toBeGreaterThan(0)
      expect(fmt.description.length).toBeGreaterThan(0)
      expect(['individual', 'team', 'head_to_head']).toContain(fmt.category)
    },
  )

  it('categoriza correctamente equipos vs head_to_head vs individual', () => {
    expect(FORMATS.stroke_play.category).toBe('individual')
    expect(FORMATS.stableford.category).toBe('individual')
    expect(FORMATS.match_play.category).toBe('head_to_head')
    expect(FORMATS.best_ball.category).toBe('team')
    expect(FORMATS.scramble.category).toBe('team')
    expect(FORMATS.foursome.category).toBe('team')
  })
})

describe('Helpers de formato por equipo — fuente única de verdad', () => {
  it('TEAM_FORMAT_KEYS = exactamente los 3 formatos por equipo, derivados del registry', () => {
    expect([...TEAM_FORMAT_KEYS]).toEqual(['best_ball', 'scramble', 'foursome'])
  })

  it('TEAM_FORMAT_KEYS se deriva de category === "team" (no es una lista hardcodeada paralela)', () => {
    // Si alguien agrega un formato con category "team" al registry, debe entrar
    // automáticamente acá. Esto pinea que la fuente es el registry, no un array suelto.
    const esperado = KNOWN_FORMAT_KEYS.filter(k => FORMATS[k].category === 'team')
    expect([...TEAM_FORMAT_KEYS]).toEqual(esperado)
  })

  it('isTeamFormat() reconoce los formatos por equipo y rechaza el resto', () => {
    expect(isTeamFormat('best_ball')).toBe(true)
    expect(isTeamFormat('scramble')).toBe(true)
    expect(isTeamFormat('foursome')).toBe(true)
    expect(isTeamFormat('stroke_play')).toBe(false)
    expect(isTeamFormat('stableford')).toBe(false)
    expect(isTeamFormat('match_play')).toBe(false)
  })

  it('isTeamFormat() es seguro ante null / undefined / desconocido', () => {
    expect(isTeamFormat(null)).toBe(false)
    expect(isTeamFormat(undefined)).toBe(false)
    expect(isTeamFormat('')).toBe(false)
    expect(isTeamFormat('formato_inventado')).toBe(false)
  })

  it('SHARED_BALL excluye best_ball (cada jugador su bola) e incluye scramble/foursome', () => {
    expect([...SHARED_BALL_FORMAT_KEYS]).toEqual(['scramble', 'foursome'])
    expect(isSharedBallFormat('scramble')).toBe(true)
    expect(isSharedBallFormat('foursome')).toBe(true)
    expect(isSharedBallFormat('best_ball')).toBe(false)
    expect(isSharedBallFormat('stroke_play')).toBe(false)
    expect(isSharedBallFormat(null)).toBe(false)
  })

  it('seJuegaComoCopa(): solo match play por tarjetas de grupo y con el neto a la vista', () => {
    const copa = { formato: 'match_play', caminoRondaLibre: true, netoVisible: true }
    expect(seJuegaComoCopa(copa)).toBe(true)
    expect(seJuegaComoCopa({ ...copa, caminoRondaLibre: false })).toBe(false)
    expect(seJuegaComoCopa({ ...copa, netoVisible: false })).toBe(false)
    for (const k of ['stroke_play', 'stableford', 'best_ball', 'scramble', 'foursome', null]) {
      expect(seJuegaComoCopa({ ...copa, formato: k })).toBe(false)
    }
  })

  it('isMatchPlayFormat() reconoce match_play y rechaza el resto', () => {
    expect(isMatchPlayFormat('match_play')).toBe(true)
    for (const k of ['stroke_play', 'stableford', 'best_ball', 'scramble', 'foursome']) {
      expect(isMatchPlayFormat(k)).toBe(false)
    }
    expect(isMatchPlayFormat(null)).toBe(false)
    expect(isMatchPlayFormat(undefined)).toBe(false)
    expect(isMatchPlayFormat('')).toBe(false)
    expect(isMatchPlayFormat('formato_inventado')).toBe(false)
    expect(isMatchPlayFormat('constructor')).toBe(false)
  })
})

describe('getFormat() — fallback observado', () => {
  beforeEach(() => {
    captureErrorMock.mockClear()
  })

  it('devuelve el formato correcto para una key conocida sin loggear', () => {
    const fmt = getFormat('best_ball')
    expect(fmt.name).toBe('Best Ball')
    expect(captureErrorMock).not.toHaveBeenCalled()
  })

  it('cae a stroke_play y loggea captureError ante key desconocida', () => {
    const fmt = getFormat('match_play_x_bandera')
    expect(fmt.name).toBe('Stroke Play')
    expect(captureErrorMock).toHaveBeenCalledTimes(1)
    const [err, options] = captureErrorMock.mock.calls[0]
    expect(err).toBeInstanceOf(Error)
    expect((err as Error).message).toContain('match_play_x_bandera')
    expect(options.context).toBe('golf.formats.getFormat')
    expect(options.level).toBe('warning')
    expect(options.meta).toMatchObject({ key: 'match_play_x_bandera' })
  })

  it('cae a stroke_play y loggea ante string vacío', () => {
    const fmt = getFormat('')
    expect(fmt.name).toBe('Stroke Play')
    expect(captureErrorMock).toHaveBeenCalledTimes(1)
  })
})

describe('getFormatStrict() — boundary estricto', () => {
  it('devuelve el formato correcto para una key conocida', () => {
    const fmt = getFormatStrict('foursome')
    expect(fmt.name).toBe('Foursome')
  })

  it.each(['stroke_play', 'stableford', 'match_play', 'best_ball', 'scramble', 'foursome'])(
    'no tira para la key canónica %s',
    (key) => {
      expect(() => getFormatStrict(key)).not.toThrow()
    },
  )

  it('tira con mensaje informativo ante key desconocida', () => {
    expect(() => getFormatStrict('bola_pinta')).toThrow(/Formato desconocido.*bola_pinta/)
  })

  it('tira ante string vacío', () => {
    expect(() => getFormatStrict('')).toThrow(/Formato desconocido/)
  })

  it('el mensaje lista los formatos válidos para ayudar al developer', () => {
    try {
      getFormatStrict('xyz')
      throw new Error('no debería llegar aquí')
    } catch (err) {
      const msg = (err as Error).message
      for (const key of ['stroke_play', 'stableford', 'match_play', 'best_ball', 'scramble', 'foursome']) {
        expect(msg).toContain(key)
      }
    }
  })
})

describe('resolveFormatoJuego — una sola respuesta a "qué formato juega"', () => {
  it('gana formato_juego cuando las dos columnas discrepan', () => {
    // Caso real de prod: 3 torneos con format='stableford' y
    // formato_juego='stroke_play'. El scorer escribía puntos stableford
    // mientras su propio Resumen rankeaba stroke play.
    expect(resolveFormatoJuego({ format: 'stableford', formato_juego: 'stroke_play' })).toBe('stroke_play')
  })

  it('cae a format cuando formato_juego no está (filas viejas)', () => {
    expect(resolveFormatoJuego({ format: 'stableford', formato_juego: null })).toBe('stableford')
  })

  it('sin ninguna de las dos, stroke play', () => {
    expect(resolveFormatoJuego({})).toBe('stroke_play')
    expect(resolveFormatoJuego({ format: null, formato_juego: null })).toBe('stroke_play')
  })

  it('el scorer y el board leen lo MISMO', () => {
    const t = { format: 'stableford', formato_juego: 'stroke_play' }
    // Write path (puntos) y read path (ranking) parten del mismo valor.
    expect(isStablefordFormat(resolveFormatoJuego(t))).toBe(false)
  })
})

describe('netoSeAplicaAlTotal (sin marcas de golpes por hoyo)', () => {
  it('stroke play neto y bola compartida neta: el hándicap va al total', async () => {
    const { netoSeAplicaAlTotal } = await import('./index')
    expect(netoSeAplicaAlTotal('stroke_play', 'neto')).toBe(true)
    expect(netoSeAplicaAlTotal(null, 'neto')).toBe(true)
    expect(netoSeAplicaAlTotal('scramble', 'neto')).toBe(true)
    expect(netoSeAplicaAlTotal('foursome', 'neto')).toBe(true)
  })
  it('hoyo a hoyo (match play, best ball, stableford, skins) o gross: no', async () => {
    const { netoSeAplicaAlTotal } = await import('./index')
    expect(netoSeAplicaAlTotal('match_play', 'neto')).toBe(false)
    expect(netoSeAplicaAlTotal('best_ball', 'neto')).toBe(false)
    expect(netoSeAplicaAlTotal('stableford', 'neto')).toBe(false)
    expect(netoSeAplicaAlTotal('skins', 'neto')).toBe(false)
    expect(netoSeAplicaAlTotal('scramble', 'gross')).toBe(false)
    expect(netoSeAplicaAlTotal('stroke_play', null)).toBe(false)
  })
})

describe('formatoRealDelTorneo (LB-I: en vivo y scorer deciden copa con el mismo formato)', () => {
  it('formato_juego manda; format de respaldo; clave desconocida o vacía → stroke_play', async () => {
    const { formatoRealDelTorneo } = await import('./index')
    expect(formatoRealDelTorneo({ formato_juego: 'match_play', format: 'stroke_play' })).toBe('match_play')
    expect(formatoRealDelTorneo({ formato_juego: null, format: 'match_play' })).toBe('match_play')
    expect(formatoRealDelTorneo({ formato_juego: 'Match Play', format: 'match_play' })).toBe('stroke_play')
    expect(formatoRealDelTorneo({})).toBe('stroke_play')
  })
})

describe('copaPorIniciar', () => {
  const base = { formato: 'match_play', sinEmpezar: true, caminoRondaLibre: false, grupos: 6 }
  it('match play por grupos que no empieza: se arma la copa (0 a 0)', () => {
    expect(copaPorIniciar(base)).toBe(true)
  })
  it('ya con tarjetas es seJuegaComoCopa, no por iniciar', () => {
    expect(copaPorIniciar({ ...base, caminoRondaLibre: true })).toBe(false)
  })
  it('empezado, sin grupos o de otro formato: no', () => {
    expect(copaPorIniciar({ ...base, sinEmpezar: false })).toBe(false)
    expect(copaPorIniciar({ ...base, grupos: 0 })).toBe(false)
    expect(copaPorIniciar({ ...base, formato: 'scramble' })).toBe(false)
  })
})
