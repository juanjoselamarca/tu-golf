// El dibujo de la imagen del resultado. No sabe de golf ni de red: recibe qué decir (`ImagenDelResultado`) y la foto.
import type { FilaDeLaImagen, HoyoDeLaImagen, ImagenDelResultado, MitadDeLaImagen } from '@/golf/share/imagen-del-resultado'
import { altoDeMitad, disponer, renglonesDe, type FilaUbicada, type VarianteDeImagen } from './disposicion'
import { dibujarDuelo } from './duelo'
import { ALTO, ALTO_CABECERA, ALTO_FRANJA, ALTO_TITULOS, ANCHO, COLOR, MARGEN, TARJETA } from './estilo'
import { rect, type Ctx } from './lienzo'
import { escribir, letraQueCabe, medir, nombreQueCabe, recortar, textoQueCabe, type Letra } from './texto'

export interface FotoDibujable {
  imagen: CanvasImageSource
  ancho: number
  alto: number
  /** Qué parte se conserva al recortar, de 0 (izquierda, arriba) a 1. */
  encuadre: { x: number; y: number }
}

const DERECHA = ANCHO - MARGEN

function dibujarFoto(ctx: Ctx, foto: FotoDibujable | null, y: number, alto: number) {
  rect(ctx, 0, y, ANCHO, alto, COLOR.sinFoto)
  if (!foto) return
  const escala = Math.max(ANCHO / foto.ancho, alto / foto.alto)
  const sw = ANCHO / escala
  const sh = alto / escala
  ctx.drawImage(foto.imagen, (foto.ancho - sw) * foto.encuadre.x, (foto.alto - sh) * foto.encuadre.y, sw, sh, 0, y, ANCHO, alto)
}

function dibujarCabecera(ctx: Ctx, { club, fecha }: ImagenDelResultado) {
  rect(ctx, 0, 0, ANCHO, ALTO_CABECERA, COLOR.navy)
  const centro = ALTO_CABECERA / 2
  const marca: Letra = { px: 68, peso: 700, color: '#ffffff', aire: -0.04 }
  escribir(ctx, 'Golfers', MARGEN, centro, marca)
  const anchoMarca = medir(ctx, 'Golfers', marca)
  escribir(ctx, '+', MARGEN + anchoMarca, centro, { ...marca, color: COLOR.mas })

  const ancho = DERECHA - MARGEN - anchoMarca - 90
  const letra = letraQueCabe(ctx, club, { px: 29, peso: 600, color: '#ffffff' }, ancho, 22)
  escribir(ctx, recortar(ctx, club, letra, ancho), DERECHA, fecha ? centro - 20 : centro, letra, 'right')
  if (fecha) escribir(ctx, fecha, DERECHA, centro + 20, { px: 29, peso: 400, color: COLOR.grisSobreNavy }, 'right')
}

/** Las letras de una fila según gane o no y cuánto se achicó. */
function letrasDe({ fila, escala }: Pick<FilaUbicada, 'fila' | 'escala'>, empatados: boolean) {
  const px = (n: number) => Math.round(n * escala)
  const doble = fila.nombres.length > 1
  const tinta = fila.gana ? '#ffffff' : COLOR.texto
  const gris = fila.gana ? COLOR.grisSobreNavy : COLOR.gris
  const nombre = doble ? (fila.gana && !empatados ? 46 : 38) : fila.gana ? 56 : 44
  return {
    posicion: { px: px(44), peso: 400, color: gris } as Letra,
    nombre: { px: px(nombre), peso: fila.gana ? 700 : 500, color: tinta, aire: fila.gana ? -0.025 : -0.01 } as Letra,
    detalle: { px: px(28), peso: 400, color: gris } as Letra,
    hcp: { px: px(44), peso: 400, color: gris } as Letra,
    valor: { px: px(44), peso: 500, color: tinta } as Letra,
    principal: (fila.gana
      ? { px: px(empatados ? 96 : 124), peso: 700, color: COLOR.oro, aire: -0.045 }
      : { px: px(64), peso: 700, color: tinta, aire: -0.02 }) as Letra,
  }
}
type Letras = ReturnType<typeof letrasDe>

const letraDeColumna = (l: Letras, i: number, columnas: readonly string[]): Letra =>
  i === columnas.length - 1 ? l.principal : columnas[i] === 'HCP' ? l.hcp : l.valor

const ROTULO: Letra = { px: 28, peso: 400, color: COLOR.gris }
const SEPARACION = 44

/** El borde derecho de cada columna: cada una mide lo que ocupa su texto más ancho. */
function bordesDeColumnas(ctx: Ctx, columnas: readonly string[], filas: readonly { fila: FilaDeLaImagen; letras: Letras }[]) {
  const bordes: number[] = []
  let derecha = DERECHA
  for (let i = columnas.length - 1; i >= 0; i--) {
    bordes[i] = derecha
    const ancho = Math.max(medir(ctx, columnas[i], ROTULO), ...filas.map(({ fila, letras }) => medir(ctx, fila.valores[i], letraDeColumna(letras, i, columnas))))
    derecha -= ancho + SEPARACION
  }
  return { bordes, finDeNombres: derecha }
}

function dibujarNombre(ctx: Ctx, fila: FilaDeLaImagen, letras: Letras, x: number, ancho: number, centro: number) {
  const queCabe = fila.esEquipo ? textoQueCabe : nombreQueCabe
  const lineas = [
    ...fila.nombres.map(texto => ({ texto, letra: letras.nombre })),
    ...(fila.detalle ? [{ texto: fila.detalle, letra: letras.detalle }] : []),
  ].map(({ texto, letra }) => queCabe(ctx, texto, letra, ancho))
  // Los dos nombres de una pareja, al mismo tamaño.
  const pxNombre = Math.min(...lineas.slice(0, fila.nombres.length).map(l => l.letra.px))
  const interlinea = pxNombre * 1.15
  lineas.forEach(({ texto, letra }, i) => {
    const final = i < fila.nombres.length ? { ...letra, px: pxNombre } : letra
    escribir(ctx, recortar(ctx, texto, final, ancho), x, centro + (i - (lineas.length - 1) / 2) * interlinea, final)
  })
}

function dibujarHoyo(ctx: Ctx, h: HoyoDeLaImagen, x: number, centro: number) {
  const birdie = h.marca === 'birdie' || h.marca === 'eagle'
  const doble = h.marca === 'eagle' || h.marca === 'doble'
  ctx.strokeStyle = birdie ? COLOR.birdie : COLOR.bogey
  for (const lado of h.marca ? (doble ? [56, 66] : [56]) : []) {
    ctx.lineWidth = birdie && !doble ? 4 : 2
    ctx.beginPath()
    if (birdie) ctx.arc(x, centro, lado / 2, 0, Math.PI * 2)
    else ctx.rect(x - lado / 2, centro - lado / 2, lado, lado)
    ctx.stroke()
  }
  escribir(ctx, h.score == null ? '—' : String(h.score), x, centro, { px: 38, peso: 600, color: birdie ? COLOR.birdieTexto : COLOR.texto }, 'center')
}

function dibujarMitad(ctx: Ctx, m: MitadDeLaImagen, y: number) {
  const { aire, renglon, score, rotulo } = TARJETA
  const paso = (ANCHO - MARGEN * 2 - rotulo) / 10
  const centroDe = (i: number) => MARGEN + rotulo + paso * (i + 0.5)
  const [yHoyo, yPar] = [y + aire + renglon / 2, y + aire + renglon * 1.5]
  const finDeRenglones = y + aire + renglon * renglonesDe(m)
  const yScore = finDeRenglones + score / 2
  const chica: Letra = { px: 29, peso: 400, color: COLOR.gris }
  const total: Letra = { ...chica, peso: 700 }

  escribir(ctx, 'Hoyo', MARGEN, yHoyo, ROTULO)
  if (m.par != null) escribir(ctx, 'Par', MARGEN, yPar, ROTULO)
  escribir(ctx, 'Score', MARGEN, yScore, { ...ROTULO, color: COLOR.texto })
  rect(ctx, MARGEN, finDeRenglones, ANCHO - MARGEN * 2, 2, COLOR.lineaTarjeta)
  m.hoyos.forEach((h, i) => {
    escribir(ctx, String(h.numero), centroDe(i), yHoyo, chica, 'center')
    if (h.par != null) escribir(ctx, String(h.par), centroDe(i), yPar, chica, 'center')
    dibujarHoyo(ctx, h, centroDe(i), yScore)
  })
  escribir(ctx, m.rotulo, centroDe(9), yHoyo, total, 'center')
  if (m.par != null) escribir(ctx, String(m.par), centroDe(9), yPar, total, 'center')
  escribir(ctx, String(m.score), centroDe(9), yScore, { px: 38, peso: 700, color: COLOR.texto }, 'center')
}

/** La franja con los primeros `n`: cada nombre ya medido para su parte del ancho. */
function repartirFranja(ctx: Ctx, todas: readonly FilaDeLaImagen[], n: number) {
  const ancho = (ANCHO - MARGEN * 2) / (n + (n < todas.length ? 1 : 0))
  return {
    ancho,
    filas: todas.slice(0, n).map(f => {
      // Uno solo tiene toda la franja: va con su nombre completo.
      const quien = todas.length === 1 ? f.nombres.join(' y ') : f.corto
      const numero = f.valores[f.valores.length - 1]
      const libre = ancho - 28 - (numero ? medir(ctx, numero, NUMERO_DE_LA_FRANJA) + 14 : 0)
      const letra = letraQueCabe(ctx, quien, { px: 38, peso: 500, color: COLOR.gris }, libre, 24)
      const nombre = recortar(ctx, quien, letra, libre)
      return { nombre, cortado: nombre !== quien, numero, letra }
    }),
  }
}
const NUMERO_DE_LA_FRANJA: Letra = { px: 42, peso: 700, color: COLOR.texto }

/** Los que no ganaron, repartidos en una línea: nombre corto y su número. */
function dibujarFranja(ctx: Ctx, todas: readonly FilaDeLaImagen[], y: number) {
  const centro = y + ALTO_FRANJA / 2
  // Más de cuatro no caben legibles: los tres primeros y cuántos faltan (la tabla entera va en la otra imagen).
  let n = todas.length > 4 ? 3 : todas.length
  let franja = repartirFranja(ctx, todas, n)
  // Dos nombres parecidos cortados en el mismo punto se leen como el mismo: se muestran menos, con más espacio.
  const seConfunden = () => franja.filas.some((f, i) => f.cortado && franja.filas.some((g, j) => j !== i && g.nombre === f.nombre))
  while (n > 1 && seConfunden()) franja = repartirFranja(ctx, todas, --n)

  if (n < todas.length) {
    escribir(ctx, `y ${todas.length - n} más`, MARGEN + franja.ancho * n, centro, { px: 38, peso: 500, color: COLOR.gris })
  }
  franja.filas.forEach((f, i) => {
    const x = MARGEN + franja.ancho * i
    escribir(ctx, f.nombre, x, centro, f.letra)
    if (f.numero) escribir(ctx, f.numero, x + medir(ctx, f.nombre, f.letra) + 14, centro, NUMERO_DE_LA_FRANJA)
  })
}

export function dibujarResultado(ctx: Ctx, imagen: ImagenDelResultado, foto: FotoDibujable | null, variante: VarianteDeImagen) {
  const d = disponer(imagen, variante)
  const { columnas } = imagen
  const empatados = imagen.filas.filter(f => f.gana).length > 1
  rect(ctx, 0, 0, ANCHO, ALTO, COLOR.fondo)
  dibujarFoto(ctx, foto, d.foto.y, d.foto.alto)
  dibujarCabecera(ctx, imagen)

  const filas = d.filas.map(u => ({ ...u, letras: letrasDe(u, empatados) }))
  const { bordes, finDeNombres } = bordesDeColumnas(ctx, columnas, filas)

  const centroTitulos = d.titulosY + ALTO_TITULOS / 2
  columnas.forEach((c, i) => { if (c) escribir(ctx, c, bordes[i], centroTitulos, ROTULO, 'right') })
  const titulo: Letra = { px: 38, peso: 700, color: COLOR.texto, aire: -0.025 }
  escribir(ctx, imagen.titulo, MARGEN, centroTitulos, titulo)
  if (imagen.subtitulo) {
    const x = MARGEN + medir(ctx, imagen.titulo, titulo) + 16
    const primera = columnas.findIndex(c => c !== '')
    // Sin columnas (match play) tiene todo el renglón.
    const ancho = (primera < 0 ? DERECHA : bordes[primera] - medir(ctx, columnas[primera], ROTULO) - 24) - x
    const letra = letraQueCabe(ctx, imagen.subtitulo, ROTULO, ancho, 22)
    escribir(ctx, recortar(ctx, imagen.subtitulo, letra, ancho), x, centroTitulos + 2, letra)
  }

  const anchoPosicion = Math.max(0, ...filas.map(({ fila, letras }) => (fila.posicion ? medir(ctx, fila.posicion, letras.posicion) + 22 : 0)))
  const xNombre = MARGEN + (anchoPosicion > 0 ? Math.max(66, anchoPosicion) : 0)
  filas.forEach(({ fila, letras, y, alto }, i) => {
    const centro = y + alto / 2
    if (fila.gana) rect(ctx, 0, y, ANCHO, alto, COLOR.navy)
    const anterior = filas[i - 1]?.fila
    if (anterior && anterior.gana === fila.gana) rect(ctx, 0, y, ANCHO, 2, fila.gana ? COLOR.lineaNavy : COLOR.linea)
    else if (i === 0 && !fila.gana) rect(ctx, 0, y, ANCHO, 2, COLOR.linea)
    if (fila.posicion) escribir(ctx, fila.posicion, MARGEN, centro, letras.posicion)
    dibujarNombre(ctx, fila, letras, xNombre, finDeNombres - xNombre, centro)
    fila.valores.forEach((v, c) => { if (v) escribir(ctx, v, bordes[c], centro, letraDeColumna(letras, c, columnas), 'right') })
  })

  if (imagen.duelo && d.duelo) dibujarDuelo(ctx, imagen.duelo, d.duelo)
  if (d.franja) dibujarFranja(ctx, d.franja.filas, d.franja.y)
  if (d.tarjetaY != null) {
    let y = d.tarjetaY
    for (const m of imagen.tarjeta ?? []) {
      dibujarMitad(ctx, m, y)
      y += altoDeMitad(m)
    }
  }
}
