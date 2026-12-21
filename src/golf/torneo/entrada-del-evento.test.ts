import { describe, it, expect } from 'vitest'
import {
  entradaDelTorneo, etiquetaAnotar, ofrecerEntrarParaAnotar, type TorneoDeLaEntrada, destinoDirectoDelAnotador,
  avisoAlQueVinoAAnotar, rutaDelEvento, rutaParaEntrarAAnotar, volverDelPanelDelTorneo, VOLVER_A_MIS_TORNEOS, TEXTO_ABRIR_INSCRIPCIONES, TOCA_ABRIR_INSCRIPCIONES,
} from './entrada-del-evento'

// 10-dic-2026 al mediodía en Chile (UTC-3).
const DIA = new Date('2026-12-10T15:00:00Z')
const ANTES = new Date('2026-12-01T15:00:00Z')
const DESPUES = new Date('2026-12-20T15:00:00Z')

const RYDER: TorneoDeLaEntrada = { slug: 'lb-ryder', name: 'Ryder Junior vs Senior', status: 'in_progress', date_start: '2026-12-10' }
const TARJETA = { torneoSlug: 'lb-ryder', grupos: ['Match 2'], href: '/ronda-libre/ABC123/score-grupo' }
const OTRA = { torneoSlug: 'lb-padre-hijo', grupos: ['Salida 1'], href: '/ronda-libre/XYZ999/score-grupo' }

describe('entradaDelTorneo', () => {
  it('torneo cerrado con una tarjeta que quedó «en curso» (?portada=1): no ofrece anotar, lleva al resultado', () => {
    for (const status of ['closed', 'published', 'finished'] as const) {
      const e = entradaDelTorneo({ ...RYDER, status }, DIA, 'u-anota', [TARJETA], false)
      expect(e.anotar).toEqual([])
      expect(e.verEnVivo).toBeNull()
    }
    const cerrado = entradaDelTorneo({ ...RYDER, status: 'closed' }, DIA, 'u-anota', [TARJETA], false)
    expect(cerrado.resultado?.href).toBe('/torneo/lb-ryder/en-vivo')
    // Iniciado, la misma tarjeta sí se ofrece.
    expect(entradaDelTorneo(RYDER, DIA, 'u-anota', [TARJETA], false).anotar).toHaveLength(1)
  })

  it('espectador anónimo con el torneo en juego: la tarjeta lleva a «Ver en vivo», sin anotar ni panel', () => {
    const e = entradaDelTorneo(RYDER, DIA, null, [TARJETA], false)
    expect(e.estado).toBe('en_curso')
    expect(e.ficha).toBeNull()
    expect(e.anotar).toEqual([])
    expect(e.verEnVivo).toEqual({ href: '/torneo/lb-ryder/en-vivo', etiqueta: 'Ver en vivo' })
    expect(e.panel).toBeNull()
  })

  it('con sesión y sin rol: igual que el espectador', () => {
    const e = entradaDelTorneo(RYDER, DIA, 'u-cualquiera', [], false)
    expect(e.verEnVivo?.href).toBe('/torneo/lb-ryder/en-vivo')
    expect(e.anotar).toEqual([])
    expect(e.panel).toBeNull()
  })

  it('anotador: «Anotar Match 2» a su tarjeta y la tarjeta sigue llevando al en vivo', () => {
    const e = entradaDelTorneo(RYDER, DIA, 'u-anota', [TARJETA, OTRA], false)
    expect(e.anotar).toEqual([{ href: '/ronda-libre/ABC123/score-grupo', etiqueta: 'Anotar Match 2' }])
    expect(e.verEnVivo?.href).toBe('/torneo/lb-ryder/en-vivo')
    expect(e.panel).toBeNull()
  })

  it('la tarjeta de otro torneo del evento no aparece en este', () => {
    const e = entradaDelTorneo(RYDER, DIA, 'u-anota', [OTRA], false)
    expect(e.anotar).toEqual([])
  })

  it('organizador: «Panel de <torneo>» en cualquier estado, incluso en borrador', () => {
    expect(entradaDelTorneo(RYDER, DIA, 'org', [], true).panel).toEqual({ href: '/organizador/lb-ryder/jugadores', etiqueta: 'Panel de Ryder Junior vs Senior' })
    const borrador = entradaDelTorneo({ ...RYDER, status: 'draft' }, ANTES, 'org', [], true)
    expect(borrador.panel?.href).toBe('/organizador/lb-ryder/jugadores')
    expect(borrador.ficha).toBeNull()
    expect(borrador.verEnVivo).toBeNull()
  })

  it('the panel follows the permission, not ownership; never without a session', () => {
    expect(entradaDelTorneo(RYDER, DIA, 'u-admin', [], true).panel?.href).toBe('/organizador/lb-ryder/jugadores')
    expect(entradaDelTorneo(RYDER, DIA, 'org', [], false).panel).toBeNull()
    expect(entradaDelTorneo(RYDER, DIA, null, [], true).panel).toBeNull()
  })

  it('antes del evento (inscripciones abiertas): la tarjeta lleva a la ficha, sin «Ver en vivo»', () => {
    const e = entradaDelTorneo({ ...RYDER, status: 'open' }, ANTES, null, [], false)
    expect(e.estado).toBe('por_jugar')
    expect(e.ficha).toBe('/torneo/lb-ryder')
    expect(e.verEnVivo).toBeNull()
  })

  it('terminado: la tarjeta lleva al resultado (el en vivo final), no a la ficha de inscripción', () => {
    for (const quien of [null, 'u-x']) {
      const e = entradaDelTorneo({ ...RYDER, status: 'closed' }, DESPUES, quien, [], false)
      expect(e.estado).toBe('finalizado')
      expect(e.ficha).toBeNull()
      expect(e.verEnVivo).toBeNull()
      expect(e.resultado).toEqual({ href: '/torneo/lb-ryder/en-vivo', etiqueta: 'Ver resultado' })
    }
    // Cerrado el mismo día (el Ryder termina antes que el Padre-Hijo): igual.
    expect(entradaDelTorneo({ ...RYDER, status: 'closed' }, DIA, null, [], false).resultado?.href).toBe('/torneo/lb-ryder/en-vivo')
    // Olvidado en curso y finalizado por fecha: también es un resultado.
    expect(entradaDelTorneo(RYDER, DESPUES, null, [], false).resultado?.href).toBe('/torneo/lb-ryder/en-vivo')
  })

  it('iniciado la víspera (prueba en la mesa del 9-dic): en juego para todos, aunque la fecha diga mañana', () => {
    const VISPERA = new Date('2026-12-09T15:00:00Z')
    for (const quien of [null, 'u-jugador-que-no-anota']) {
      const e = entradaDelTorneo(RYDER, VISPERA, quien, [], false)
      expect(e.estado).toBe('por_jugar')
      expect(e.iniciado).toBe(true)
      expect(e.ficha).toBeNull()
      expect(e.resultado).toBeNull()
      expect(e.verEnVivo).toEqual({ href: '/torneo/lb-ryder/en-vivo', etiqueta: 'Ver en vivo' })
    }
  })

  it('borrador o con inscripciones abiertas: nunca en vivo ni resultado', () => {
    expect(entradaDelTorneo({ ...RYDER, status: 'open' }, DIA, 'u-x', [], false).verEnVivo).toBeNull()
    expect(entradaDelTorneo({ ...RYDER, status: 'draft' }, DIA, null, [], false).resultado).toBeNull()
  })

  it('tarjeta todavía en curso con el torneo ya «Finalizado» por fecha: el anotador la sigue encontrando', () => {
    const e = entradaDelTorneo(RYDER, DESPUES, 'u-anota', [TARJETA], false)
    expect(e.estado).toBe('finalizado')
    expect(e.anotar).toHaveLength(1)
    expect(e.ficha).toBeNull()
    expect(e.verEnVivo?.href).toBe('/torneo/lb-ryder/en-vivo')
  })

  it('sin sesión nunca hay «Anotar», aunque llegue una tarjeta', () => {
    expect(entradaDelTorneo(RYDER, DIA, null, [TARJETA], false).anotar).toEqual([])
  })
})

describe('etiquetaAnotar', () => {
  it('con nombre de grupo y sin él', () => {
    expect(etiquetaAnotar(' Grupo 3 ')).toBe('Anotar Grupo 3')
    expect(etiquetaAnotar(null)).toBe('Anotar tu tarjeta')
    expect(etiquetaAnotar('  ')).toBe('Anotar tu tarjeta')
    expect(etiquetaAnotar(['Match 2'])).toBe('Anotar Match 2')
  })
  it('una pantalla con varias tarjetas (su salida): lo común una vez', () => {
    expect(etiquetaAnotar(['Match 3', 'Match 4'])).toBe('Anotar Match 3 y 4')
    expect(etiquetaAnotar(['Match 2', 'Match 3', 'Match 4'])).toBe('Anotar Match 2, 3 y 4')
    expect(etiquetaAnotar(['Grupo  1 A', 'Grupo 1 B'])).toBe('Anotar Grupo 1 A y B')
  })
  it('sin palabra común, los nombres enteros; con un grupo sin nombre, «tus tarjetas»', () => {
    expect(etiquetaAnotar(['P1 Lamarca', 'P2 Undurraga'])).toBe('Anotar P1 Lamarca y P2 Undurraga')
    expect(etiquetaAnotar(['Capitanes', 'Match 4'])).toBe('Anotar Capitanes y Match 4')
    // «Match» y «Match 4»: la palabra común no puede ser el nombre entero de uno.
    expect(etiquetaAnotar(['Match', 'Match 4'])).toBe('Anotar Match y Match 4')
    expect(etiquetaAnotar(['Match 3', null])).toBe('Anotar tus tarjetas')
  })
})

describe('entradaDelTorneo con una salida', () => {
  it('un botón por pantalla: la salida M3 + M4 es «Anotar Match 3 y 4» a la primera; una sola sigue igual', () => {
    const salida = { torneoSlug: 'lb-ryder', grupos: ['Match 3', 'Match 4'], href: '/ronda-libre/M3/score-grupo' }
    const e = entradaDelTorneo(RYDER, DIA, 'u-anota', [salida, TARJETA], false)
    expect(e.anotar).toEqual([
      { href: '/ronda-libre/M3/score-grupo', etiqueta: 'Anotar Match 3 y 4' },
      { href: '/ronda-libre/ABC123/score-grupo', etiqueta: 'Anotar Match 2' },
    ])
  })
})

describe('ofrecerEntrarParaAnotar', () => {
  const enJuego = entradaDelTorneo(RYDER, DIA, null, [], false)
  const porJugar = entradaDelTorneo({ ...RYDER, status: 'open' }, ANTES, null, [], false)
  it('sin sesión y con un torneo en juego: sí', () => {
    expect(ofrecerEntrarParaAnotar(null, [porJugar, enJuego])).toBe(true)
  })
  it('antes del evento: no (todavía no hay tarjetas)', () => {
    expect(ofrecerEntrarParaAnotar(null, [porJugar, porJugar])).toBe(false)
  })
  it('torneo iniciado la víspera (in_progress, fecha mañana): sí, sus tarjetas ya existen', () => {
    const vispera = entradaDelTorneo(RYDER, new Date('2026-12-09T15:00:00Z'), null, [], false)
    expect(vispera.estado).toBe('por_jugar')
    expect(vispera.iniciado).toBe(true)
    expect(ofrecerEntrarParaAnotar(null, [porJugar, vispera])).toBe(true)
  })
  it('con sesión: no', () => {
    expect(ofrecerEntrarParaAnotar('u1', [enJuego])).toBe(false)
  })
})

describe('destinoDirectoDelAnotador', () => {
  const t = (href: string) => ({ torneoSlug: 'lb-ryder', grupos: ['Match 3', 'Match 4'], href })
  const EN_JUEGO = [{ slug: 'lb-ryder', status: 'in_progress' }, { slug: 'lb-ph', status: 'in_progress' }]
  it('una sola pantalla en curso: directo a ella', () => {
    expect(destinoDirectoDelAnotador([t('/ronda-libre/A/score-grupo')], false, EN_JUEGO)).toBe('/ronda-libre/A/score-grupo')
  })
  it('sin tarjetas, con dos pantallas o pidiendo la portada: la portada', () => {
    expect(destinoDirectoDelAnotador([], false, EN_JUEGO)).toBeNull()
    expect(destinoDirectoDelAnotador([t('/a'), t('/b')], false, EN_JUEGO)).toBeNull()
    expect(destinoDirectoDelAnotador([t('/a')], true, EN_JUEGO)).toBeNull()
  })
  it('una tarjeta que quedó «en curso» en un torneo ya cerrado no se lleva el link: la portada con los resultados', () => {
    const cerrado = [{ slug: 'lb-ryder', status: 'closed' }, { slug: 'lb-ph', status: 'in_progress' }]
    expect(destinoDirectoDelAnotador([t('/a')], false, cerrado)).toBeNull()
  })
  it('con el Ryder cerrado y una tarjeta en el Padre-Hijo, va directo a la del Padre-Hijo', () => {
    const cerrado = [{ slug: 'lb-ryder', status: 'closed' }, { slug: 'lb-ph', status: 'in_progress' }]
    expect(destinoDirectoDelAnotador([t('/a'), { torneoSlug: 'lb-ph', grupos: ['P1'], href: '/ph' }], false, cerrado)).toBe('/ph')
  })
})

describe('avisoAlQueVinoAAnotar («¿Anotas? Ingresa» → entró → su cuenta no anota nada)', () => {
  const iniciado = { nombre: 'Ryder', slug: 'lb-ryder', status: 'in_progress', entrada: { estado: 'en_curso' as const, iniciado: true, panel: null } }
  const porIniciar = { nombre: 'Padre-Hijo', slug: 'lb-padre-hijo', status: 'open', entrada: { estado: 'por_jugar' as const, iniciado: false, panel: null } }
  const cerrado = { nombre: 'Padre-Hijo', slug: 'lb-padre-hijo', status: 'closed', entrada: { estado: 'finalizado' as const, iniciado: false, panel: null } }
  const panel = { href: '/organizador/lb-ryder', etiqueta: 'Panel de Ryder' }

  it('tarjeta «en curso» en un torneo cerrado + ?anotar=1: no lo saca del aviso (sin callejón)', () => {
    const ryderCerrado = { nombre: 'Ryder', slug: 'lb-ryder', status: 'closed', entrada: { estado: 'finalizado' as const, iniciado: false, panel: null } }
    const phEnJuego = { nombre: 'Padre-Hijo', slug: 'lb-padre-hijo', status: 'in_progress', entrada: { estado: 'en_curso' as const, iniciado: true, panel: null } }
    // TARJETA es del Ryder (cerrado): no cuenta. En el Padre-Hijo en juego no anota nada → «no anotas».
    expect(avisoAlQueVinoAAnotar(true, 'u1', [TARJETA], [ryderCerrado, phEnJuego])).toEqual({ tipo: 'no_anota' })
    // Con el Padre-Hijo por iniciar: «todavía».
    expect(avisoAlQueVinoAAnotar(true, 'u1', [TARJETA], [ryderCerrado, porIniciar])).toEqual({ tipo: 'todavia', torneo: 'Padre-Hijo', enJuego: null })
    // Con el Ryder en juego, la misma tarjeta sí cuenta: sin aviso.
    expect(avisoAlQueVinoAAnotar(true, 'u1', [TARJETA], [iniciado, phEnJuego])).toBeNull()
  })

  it('vino a anotar, con sesión, sin tarjetas y todo iniciado: «no anotas»', () => {
    expect(avisoAlQueVinoAAnotar(true, 'u1', [], [iniciado, { ...iniciado, nombre: 'Padre-Hijo' }])).toEqual({ tipo: 'no_anota' })
  })
  it('el Padre-Hijo aún no se inicia (se juega el Ryder): «todavía», nunca «no anotas» (su tarjeta nace al iniciar)', () => {
    expect(avisoAlQueVinoAAnotar(true, 'u1', [], [iniciado, porIniciar])).toEqual({ tipo: 'todavia', torneo: 'Padre-Hijo', enJuego: 'Ryder' })
  })
  it('Ryder cerrado y Padre-Hijo por iniciar: «todavía» sin torneo en juego', () => {
    expect(avisoAlQueVinoAAnotar(true, 'u1', [], [{ ...cerrado, nombre: 'Ryder' }, porIniciar])).toEqual({ tipo: 'todavia', torneo: 'Padre-Hijo', enJuego: null })
  })
  it('los dos por iniciar (link guardado): «todavía» sin nombrar uno solo', () => {
    expect(avisoAlQueVinoAAnotar(true, 'u1', [], [{ ...porIniciar, nombre: 'Ryder' }, porIniciar])).toEqual({ tipo: 'todavia', torneo: null, enJuego: null })
  })
  it('el organizador (tiene panel) que entra por «¿Anotas? Ingresa»: nada', () => {
    expect(avisoAlQueVinoAAnotar(true, 'u1', [], [{ ...iniciado, entrada: { ...iniciado.entrada, panel } }, porIniciar])).toBeNull()
  })
  it('el evento ya terminó (nada por jugar): nada', () => {
    expect(avisoAlQueVinoAAnotar(true, 'u1', [], [{ ...cerrado, nombre: 'Ryder' }, cerrado])).toBeNull()
  })
  it('espectador con sesión que abre el link normal: nada', () => {
    expect(avisoAlQueVinoAAnotar(false, 'u1', [], [iniciado])).toBeNull()
  })
  it('vino a anotar y anota alguna tarjeta: nada (ve su «Anotar»)', () => {
    expect(avisoAlQueVinoAAnotar(true, 'u1', [TARJETA, OTRA], [iniciado])).toBeNull()
  })
  it('sin sesión (abrió un link con ?anotar=1 reenviado): nada, sigue viendo «¿Anotas? Ingresa»', () => {
    expect(avisoAlQueVinoAAnotar(true, null, [], [iniciado])).toBeNull()
  })
  it('rutas: la portada y la vuelta de «¿Anotas? Ingresa» con el parámetro', () => {
    expect(rutaDelEvento('lb-open-x')).toBe('/evento/lb-open-x')
    expect(rutaParaEntrarAAnotar('lb-open-x')).toBe('/evento/lb-open-x?anotar=1')
  })
})

describe('verEnVivoDeLaFicha: «Ver en vivo» en la ficha pública (UX LB P1)', () => {
  it('iniciado (aunque la fecha sea mañana) o cerrado: al en vivo del torneo', async () => {
    const { verEnVivoDeLaFicha } = await import('./entrada-del-evento')
    for (const status of ['in_progress', 'active', 'closed', 'published', 'finished']) {
      expect(verEnVivoDeLaFicha({ slug: 'lb-ryder', status })).toEqual({ href: '/torneo/lb-ryder/en-vivo', etiqueta: 'Ver en vivo' })
    }
  })
  it('borrador, inscripciones abiertas o sin status: nada', async () => {
    const { verEnVivoDeLaFicha } = await import('./entrada-del-evento')
    for (const status of ['draft', 'open', null]) expect(verEnVivoDeLaFicha({ slug: 'lb-ryder', status })).toBeNull()
  })
})

describe('panel del evento y su atajo para iniciar', () => {
  it('rutaPanelDelEvento: /organizador/evento/<slug>, escapado', async () => {
    const { rutaPanelDelEvento } = await import('./entrada-del-evento')
    expect(rutaPanelDelEvento('lb-open-2026-mxdp3lq0')).toBe('/organizador/evento/lb-open-2026-mxdp3lq0')
    expect(rutaPanelDelEvento('a b')).toBe('/organizador/evento/a%20b')
  })

  it('rutaParaIniciarElTorneo: el panel del torneo en Preparar con la hoja de inicio pedida', async () => {
    const { rutaParaIniciarElTorneo, PARAMETRO_ABRIR_INICIO } = await import('./entrada-del-evento')
    const url = new URL(rutaParaIniciarElTorneo('lb-ryder'), 'https://x.cl')
    expect(url.pathname).toBe('/organizador/lb-ryder/jugadores')
    expect(url.searchParams.get('paso')).toBe('preparar')
    expect(url.searchParams.get(PARAMETRO_ABRIR_INICIO)).toBe('1')
  })
})

describe('volverDelPanelDelTorneo', () => {
  it('en un evento vuelve a su panel; suelto (o sin saberlo), a Mis torneos', () => {
    expect(volverDelPanelDelTorneo('lb-open-2026')).toEqual({ href: '/organizador/evento/lb-open-2026', texto: 'Panel del evento' })
    expect(volverDelPanelDelTorneo(null)).toBe(VOLVER_A_MIS_TORNEOS)
    expect(VOLVER_A_MIS_TORNEOS).toEqual({ href: '/organizador', texto: 'Mis torneos' })
  })
})

describe('«Abrir inscripciones»: un solo texto', () => {
  // Estaba escrito a mano en la barra, el encabezado, la invitación y la ficha: cambiarlo en uno dejaba a los otros
  // nombrando un botón que ya no existe.
  it('ningún componente lo vuelve a escribir: todos importan TEXTO_ABRIR_INSCRIPCIONES', async () => {
    const { readdirSync, readFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const conElTexto: string[] = []
    const recorrer = (dir: string) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const ruta = join(dir, e.name)
        if (e.isDirectory()) recorrer(ruta)
        else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) && !ruta.endsWith('entrada-del-evento.ts')) {
          const codigo = readFileSync(ruta, 'utf8').split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n')
          if (/['">«]\s*Abrir inscripciones/.test(codigo)) conElTexto.push(ruta)
        }
      }
    }
    recorrer(join(process.cwd(), 'src'))
    expect(conElTexto).toEqual([])
    expect(TEXTO_ABRIR_INSCRIPCIONES).toBe('Abrir inscripciones')
    expect(TOCA_ABRIR_INSCRIPCIONES).toBe('Toca «Abrir inscripciones» abajo.')
  })
})
