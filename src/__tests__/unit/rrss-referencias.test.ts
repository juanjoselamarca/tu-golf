// El puente inbox → bandeja de referencias decide solo qué reporte del inbox es
// una referencia de RRSS y cuál es un bug. Si se equivoca para un lado, un bug
// real termina como ficha y nadie lo arregla; para el otro, las referencias
// vuelven a quedarse en el inbox y /rrss no las ve (lo que pasaba hasta el
// 19-nov: 14 analizadas, 0 en la bandeja).
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  avisoMetodo,
  binarioYtDlp,
  raicesDondeBuscar,
  conservarDeLaPrevia,
  esDeMetodo,
  marcarAplicada,
  rutaFicha,
  idDeLink,
  linkDeReferencia,
  metodoSinAplicar,
  sinUsar,
  mimeDeImagen,
  motivoDeFalloDescarga,
  validarAnalisis,
} from '../../../scripts/rrss/referencias.mjs'
import {
  agregarNota,
  categoriaAlReintentar,
  ESPERA_MERGE,
  fichaCumple,
  fichaEsperada,
  MAX_PALABRAS_NOTA,
  notaDelReporte,
  notaEsperada,
  reportesDeReferencia,
} from '../../../scripts/rrss/referencias-desde-inbox.mjs'

describe('linkDeReferencia', () => {
  it.each([
    ['https://www.instagram.com/reel/Df3T2_HJgC5/?evlk=MTNu', 'https://www.instagram.com/reel/Df3T2_HJgC5/?evlk=MTNu'],
    ['https://www.instagram.com/reels/Df3T2_HJgC5/', 'https://www.instagram.com/reels/Df3T2_HJgC5/'],
    ['https://www.instagram.com/p/Dd9oSP-pUW3/', 'https://www.instagram.com/p/Dd9oSP-pUW3/'],
    ['https://vt.tiktok.com/ZSpv4bqmC/', 'https://vt.tiktok.com/ZSpv4bqmC/'],
    ['https://www.tiktok.com/@strokesgain/video/7311', 'https://www.tiktok.com/@strokesgain/video/7311'],
    ['mira esto https://youtu.be/abc123 está bueno', 'https://youtu.be/abc123'],
    ['https://www.youtube.com/shorts/xyz', 'https://www.youtube.com/shorts/xyz'],
    ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'],
  ])('reconoce %s', (texto, esperado) => {
    expect(linkDeReferencia(texto)).toBe(esperado)
  })

  it.each([
    ['un bug sin link', 'El leaderboard no muestra el neto'],
    ['link a GitHub', 'te dejé el PR https://github.com/juanjoselamarca/tu-golf/pull/554'],
    ['link a la app', 'acá falla https://golfersplus.vercel.app/torneos/abc'],
    ['host que solo termina parecido', 'https://notinstagram.com/reel/abc'],
    ['raíz del sitio, sin pieza', 'https://www.instagram.com/'],
    ['un perfil, no una pieza', 'el botón compartir abre https://instagram.com/golfersplus/ mal'],
    ['una story', 'https://www.instagram.com/stories/golfersplus/123/'],
    ['watch sin video', 'https://www.youtube.com/watch'],
    ['vacío', null],
  ])('no confunde %s con una referencia', (_caso, texto) => {
    expect(linkDeReferencia(texto)).toBeNull()
  })
})

describe('idDeLink', () => {
  it('el mismo reel mandado dos veces (distinto token de rastreo) da la misma ficha', () => {
    expect(idDeLink('https://www.instagram.com/reel/Df3T2_HJgC5/?evlk=AAA')).toBe(
      idDeLink('https://www.instagram.com/reels/Df3T2_HJgC5/?hvrq=BBB'),
    )
  })

  it('dos videos distintos de YouTube dan dos fichas (el id va en ?v=)', () => {
    const a = idDeLink('https://www.youtube.com/watch?v=AAA&si=x')
    expect(a).toBe('watch-AAA')
    expect(a).not.toBe(idDeLink('https://www.youtube.com/watch?v=BBB'))
    expect(idDeLink('https://m.youtube.com/watch?v=AAA')).toBe(a)
  })

  it('un link corto no arrastra el query string, pero respeta mayúsculas del código', () => {
    expect(idDeLink('https://youtu.be/abc?si=token1')).toBe(idDeLink('https://youtu.be/abc?si=token2'))
    expect(idDeLink('https://vt.tiktok.com/ZSpv4bqmC/')).not.toBe(idDeLink('https://vt.tiktok.com/zspv4bqmc/'))
  })

  it('TikTok con /video/ usa el id del video', () => {
    expect(idDeLink('https://www.tiktok.com/@strokesgain/video/7311?lang=es')).toBe('video-7311')
  })
})

describe('validarAnalisis', () => {
  const completo = { formato: 'a', gancho: 'b', adaptacion_golfers: 'c', no_copiar: 'd' }

  it('deja pasar un análisis completo', () => {
    expect(validarAnalisis(completo)).toMatchObject(completo)
  })

  it('corta un análisis al que le falta algo que /rrss lee, en vez de guardar una ficha vacía', () => {
    expect(() => validarAnalisis({ ...completo, gancho: '' })).toThrow(/gancho/)
    expect(() => validarAnalisis({ formato: 'a' })).toThrow(/adaptacion_golfers/)
    expect(() => validarAnalisis(null)).toThrow(/formato/)
  })

  it('sin tipo, o con uno desconocido, la ficha es de contenido (el camino que /rrss ve)', () => {
    expect(validarAnalisis(completo).tipo).toBe('contenido')
    expect(validarAnalisis({ ...completo, tipo: 'otra-cosa', leccion_metodo: 'x' })).toMatchObject({
      tipo: 'contenido',
      leccion_metodo: '',
    })
  })

  it('método con lección queda como método; método sin lección cae a contenido en vez de perderse', () => {
    expect(validarAnalisis({ ...completo, tipo: 'metodo', leccion_metodo: '  usar un consejo  ' })).toMatchObject({
      tipo: 'metodo',
      leccion_metodo: 'usar un consejo',
    })
    expect(validarAnalisis({ ...completo, tipo: 'metodo', leccion_metodo: ' ' }).tipo).toBe('contenido')
  })
})

describe('referencias de método (links sobre cómo trabajar mejor)', () => {
  const contenido = { id: 'reel-a', formato: 'f', gancho: 'g', usada_en: [] }
  const metodo = { id: 'reel-b', tipo: 'metodo', leccion_metodo: 'consejo para decisiones', aplicada_en: [], usada_en: [] }
  const aplicada = { ...metodo, id: 'reel-c', aplicada_en: ['/consejo'] }

  it('esDeMetodo: las fichas viejas sin tipo son contenido', () => {
    expect(esDeMetodo(contenido)).toBe(false)
    expect(esDeMetodo(metodo)).toBe(true)
    expect(esDeMetodo(null)).toBe(false)
  })

  it('/rrss no recibe las de método como idea de video', () => {
    expect(sinUsar([contenido, metodo]).map((r) => r.id)).toEqual(['reel-a'])
  })

  it('metodoSinAplicar lista solo las de método que nadie aplicó todavía', () => {
    expect(metodoSinAplicar([contenido, metodo, aplicada])).toEqual([
      { id: 'reel-b', leccion: 'consejo para decisiones', nota_juanjo: undefined, url: undefined },
    ])
  })

  it('el aviso de inicio de sesión calla si no hay nada y dice cómo verlas si hay', () => {
    expect(avisoMetodo([])).toBe('')
    expect(avisoMetodo(metodoSinAplicar([metodo]))).toMatch(/1 lección de método sin aplicar.*--metodo/)
    expect(avisoMetodo(metodoSinAplicar([metodo, { ...metodo, id: 'reel-d' }]))).toMatch(/^🧭 2 lecciones/)
  })

  it('--rehacer conserva dónde se usó, dónde se aplicó y la clasificación corregida a mano', () => {
    const previa = { ...metodo, leccion_metodo: 'corregida a mano', aplicada_en: ['/consejo'], usada_en: ['t1'] }
    const { analisis, historial } = conservarDeLaPrevia({ formato: 'nuevo', tipo: 'contenido', leccion_metodo: '' }, previa)
    expect(analisis).toMatchObject({ formato: 'nuevo', tipo: 'metodo', leccion_metodo: 'corregida a mano' })
    expect(historial).toEqual({ usada_en: ['t1'], aplicada_en: ['/consejo'] })
    expect(conservarDeLaPrevia({ formato: 'x' }, null)).toEqual({ analisis: { formato: 'x' }, historial: {} })
  })

  it('marcarAplicada: exige dónde, rechaza contenido, no duplica y saca la lección del aviso', () => {
    const id = `zz-test-metodo-${process.pid}`
    const ruta = rutaFicha(id)
    try {
      writeFileSync(ruta, JSON.stringify({ ...metodo, id }))
      expect(() => marcarAplicada(id, '  ')).toThrow(/dónde/)
      marcarAplicada(id, '/consejo')
      const ficha = marcarAplicada(id, '/consejo')
      expect(ficha.aplicada_en).toEqual(['/consejo'])
      expect(metodoSinAplicar([JSON.parse(readFileSync(ruta, 'utf8'))])).toEqual([])
      writeFileSync(ruta, JSON.stringify({ ...contenido, id }))
      expect(() => marcarAplicada(id, '/consejo')).toThrow(/no es una referencia de método/)
    } finally {
      if (existsSync(ruta)) rmSync(ruta)
    }
  })
})

describe('mimeDeImagen', () => {
  it('rechaza lo que Gemini no recibe como imagen en vez de mandarlo mal etiquetado', () => {
    expect(mimeDeImagen('a/b.JPG')).toBe('image/jpeg')
    expect(mimeDeImagen('a/b.png')).toBe('image/png')
    expect(() => mimeDeImagen('a/b.heic')).toThrow(/no soportado/)
  })
})

describe('motivoDeFalloDescarga', () => {
  it('un post de imagen dice que se revisa a mano, no un error críptico de yt-dlp', () => {
    expect(motivoDeFalloDescarga('ERROR: [Instagram] Dd9oSP-pUW3: No video formats found!; please report')).toMatch(
      /post de imagen/,
    )
  })

  it('otro fallo muestra la línea de ERROR de yt-dlp', () => {
    expect(motivoDeFalloDescarga('[info] algo\nERROR: [Instagram] login required')).toBe(
      'yt-dlp no pudo bajarlo: ERROR: [Instagram] login required',
    )
  })
})

describe('reportesDeReferencia', () => {
  const r = (id: string, status: string, texto: string | null, caption: string | null = null) => ({
    id,
    status,
    texto,
    caption,
  })

  it('toma solo los pendientes con link a una pieza; deja bugs, fotos y los ya tomados', () => {
    const elegidos = reportesDeReferencia([
      r('a', 'nuevo', 'https://www.instagram.com/reel/AAA/'),
      r('b', 'triaged', null, 'https://vt.tiktok.com/BBB/'),
      r('c', 'nuevo', 'El scorer se cae al guardar'),
      r('d', 'resuelto', 'https://www.instagram.com/reel/DDD/'),
      r('e', 'en_progreso', 'https://www.instagram.com/reel/EEE/'),
      r('f', 'triaged', 'Mensaje de Max: PR https://github.com/x/y/pull/1'),
    ])
    expect(elegidos.map((x: { reporte: { id: string } }) => x.reporte.id)).toEqual(['a', 'b'])
  })

  it('un reporte largo que trae un link es un reporte, no una referencia: va al triage', () => {
    const largo = `https://www.youtube.com/watch?v=AAA ${'palabra '.repeat(MAX_PALABRAS_NOTA + 1)}`
    const corto = 'https://www.instagram.com/reel/AAA/ hacer algo así pero más pro y menos IA'
    expect(reportesDeReferencia([r('x', 'nuevo', largo)])).toEqual([])
    expect(reportesDeReferencia([r('y', 'nuevo', corto)])).toHaveLength(1)
  })
})

describe('notas del reporte', () => {
  it('la nota es lo que Juanjo escribió, sin el link', () => {
    const link = 'https://www.instagram.com/reel/AAA/'
    expect(notaDelReporte({ texto: `${link} esto pero más pro`, caption: null }, link)).toBe('esto pero más pro')
    expect(notaDelReporte({ texto: link, caption: null }, link)).toBe('')
  })

  it('agregarNota no pierde el análisis previo ni repite una línea al correr dos veces', () => {
    const cuando = new Date('2026-11-19T12:00:00Z')
    const linea = `${ESPERA_MERGE}reel-AAA`
    const una = agregarNota('29-oct analizado (Gemini)', linea, cuando)
    expect(una).toBe(`29-oct analizado (Gemini)\n2026-11-19: ${linea}`)
    expect(agregarNota(una, linea, cuando)).toBe(una)
    expect(agregarNota(null, linea, cuando)).toBe(`2026-11-19: ${linea}`)
  })

  it('fichaEsperada saca de las notas la ficha que el reporte espera ver en main y desde cuándo', () => {
    expect(fichaEsperada(`algo\n2026-11-19: ${ESPERA_MERGE}vt-tiktok-com-ZSpv4bqmC`)).toEqual({
      id: 'vt-tiktok-com-ZSpv4bqmC',
      desde: '2026-11-19',
    })
    expect(fichaEsperada('esperando promoción: abc123')).toBeNull()
    expect(fichaEsperada(null)).toBeNull()
  })

  it('un reporte reintentado vale por su última marca, no por la que no llegó', () => {
    const notas = `2026-11-10: no llegó a main la ficha RRSS: reel-A\n2026-11-19: ${ESPERA_MERGE}reel-A`
    expect(fichaEsperada(notas)).toEqual({ id: 'reel-A', desde: '2026-11-19' })
  })
})

describe('reintento de una ficha que no llegó a main', () => {
  it('un reporte con link vuelve como referencia (lo rehace links()); foto o comentario vuelven al triage', () => {
    expect(categoriaAlReintentar({ texto: 'https://www.instagram.com/reel/AAA/', caption: null })).toBe(
      'referencia-rrss',
    )
    expect(categoriaAlReintentar({ texto: null, caption: 'mira esta pantalla' })).toBeNull()
    expect(categoriaAlReintentar({ texto: 'esto pero más pro', caption: null })).toBeNull()
  })

  it('un link con nota larga (que links() no recoge) también vuelve al triage, no queda invisible', () => {
    const texto = `https://www.instagram.com/reel/AAA/ ${'palabra '.repeat(MAX_PALABRAS_NOTA + 5)}`
    expect(categoriaAlReintentar({ texto, caption: null })).toBeNull()
  })

  it('al reescribir la marca vieja, la nueva espera se anota con fecha propia', () => {
    const vieja = agregarNota(null, `${ESPERA_MERGE}reel-A`, new Date('2026-11-10T12:00:00Z'))
    const devuelta = vieja.replaceAll(ESPERA_MERGE, 'no llegó a main la ficha RRSS: ')
    expect(fichaEsperada(devuelta)).toBeNull()
    const nueva = agregarNota(devuelta, `${ESPERA_MERGE}reel-A`, new Date('2026-11-19T12:00:00Z'))
    expect(fichaEsperada(nueva)).toEqual({ id: 'reel-A', desde: '2026-11-19' })
  })
})

describe('fichaCumple (cuándo se cierra un reporte)', () => {
  it('sin la ficha en main, nunca', () => {
    expect(fichaCumple(null, '')).toBe(false)
  })

  it('una referencia sin comentario se cierra apenas la ficha está en main', () => {
    expect(fichaCumple({ nota_juanjo: '' }, '')).toBe(true)
  })

  it('un comentario sobre una ficha que ya estaba en main espera a que el comentario llegue', () => {
    expect(fichaCumple({ nota_juanjo: '' }, 'esto pero más pro')).toBe(false)
    expect(fichaCumple({ nota_juanjo: 'otra cosa · esto pero más pro' }, 'esto pero más pro')).toBe(true)
  })

  it('notaEsperada es lo que Juanjo escribió sin el link, igual que lo que se guarda en la ficha', () => {
    expect(notaEsperada({ texto: 'https://www.instagram.com/reel/AAA/ hagamos este primero', caption: null })).toBe(
      'hagamos este primero',
    )
    expect(notaEsperada({ texto: 'esto pero más pro', caption: null })).toBe('esto pero más pro')
  })
})

describe('binarioYtDlp', () => {
  it('encuentra el yt-dlp del checkout principal cuando se corre desde un worktree', () => {
    const principal = mkdtempSync(path.join(tmpdir(), 'ytdlp-principal-'))
    const worktree = mkdtempSync(path.join(tmpdir(), 'ytdlp-worktree-'))
    try {
      const bin = path.join(principal, 'out', 'rrss', 'bin')
      mkdirSync(bin, { recursive: true })
      writeFileSync(path.join(bin, 'yt-dlp.exe'), '')
      expect(binarioYtDlp({}, [worktree, principal])).toBe(path.join(bin, 'yt-dlp.exe'))
    } finally {
      rmSync(principal, { recursive: true, force: true })
      rmSync(worktree, { recursive: true, force: true })
    }
  })

  it('RRSS_YTDLP_PATH manda sobre lo que haya en out/', () => {
    const otro = mkdtempSync(path.join(tmpdir(), 'ytdlp-env-'))
    try {
      const exe = path.join(otro, 'yt-dlp.exe')
      writeFileSync(exe, '')
      expect(binarioYtDlp({ RRSS_YTDLP_PATH: exe }, [])).toBe(exe)
    } finally {
      rmSync(otro, { recursive: true, force: true })
    }
  })

  it('desde un worktree, las raíces incluyen el checkout principal', () => {
    const raices = raicesDondeBuscar()
    expect(raices.length).toBeGreaterThanOrEqual(1)
    expect(raices.every((r) => existsSync(path.join(r, 'package.json')))).toBe(true)
  })
})
