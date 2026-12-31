// Match play en la imagen: uno a cada lado y el resultado al medio, como la vista del espectador (Juanjo, 31-dic-2026).
import type { DueloDeLaImagen, LadoDelDuelo } from '@/golf/share/imagen-del-resultado'
import type { DisposicionDelDuelo } from './disposicion'
import { ALTO_CUENTAS, ANCHO, COLOR, DUELO, HOYOS_POR_FILA, MARGEN } from './estilo'
import { cuadrado, rect, type Ctx } from './lienzo'
import { escribir, letraQueCabe, medir, recortar, sinApellidoUnido, type Letra } from './texto'

const CENTRO = ANCHO / 2
const DERECHA = ANCHO - MARGEN

/** El color de cada lado: dorado quien ganó (o iba arriba). Empatados, ninguno lleva el dorado. */
function coloresDe({ lados }: DueloDeLaImagen) {
  const adelante = { fondo: COLOR.oro, letra: COLOR.navy }
  const atras = { fondo: COLOR.navy, letra: '#ffffff' }
  const [a, b] = lados
  if (a.adelante === b.adelante) return { a: atras, b: { fondo: COLOR.bogey, letra: '#ffffff' } }
  return { a: a.adelante ? adelante : atras, b: b.adelante ? adelante : atras }
}

/** El nombre en dos líneas parejas («Juan Ignacio» / «Undurraga»): al frente de otro no cabe en una. */
export function nombreEnDosLineas(ctx: Ctx, nombre: string, letra: Letra, ancho: number): { lineas: string[]; letra: Letra } {
  const palabras = nombre.trim().split(/\s+/)
  const minimo = Math.round(letra.px * 0.72)
  const largo = (lineas: readonly string[]) => Math.max(...lineas.map(l => medir(ctx, l, letra)))
  const partir = () => palabras.length === 1
    ? [palabras[0]]
    : palabras.slice(1)
      .map((_, i) => [palabras.slice(0, i + 1).join(' '), palabras.slice(i + 1).join(' ')])
      .reduce((mejor, l) => (largo(l) < largo(mejor) ? l : mejor))
  let lineas = partir()
  // Si no cabe legible, sin los últimos apellidos antes que cortado.
  const noCabe = () => largo(lineas) * (minimo / letra.px) > ancho
  while (palabras.length > 2 && noCabe()) {
    palabras.pop()
    lineas = partir()
  }
  if (noCabe()) {
    palabras.push(sinApellidoUnido(palabras.pop() ?? ''))
    lineas = partir()
  }
  const px = Math.min(...lineas.map(l => letraQueCabe(ctx, l, letra, ancho, Math.round(letra.px * 0.55)).px))
  const final = { ...letra, px }
  return { lineas: lineas.map(l => recortar(ctx, l, final, ancho)), letra: final }
}

function dibujarLado(ctx: Ctx, lado: LadoDelDuelo, x: number, alinea: 'left' | 'right', ancho: number, centro: number, pareja: boolean) {
  const destaca = lado.adelante || pareja
  const { lineas, letra } = nombreEnDosLineas(ctx, lado.nombre, {
    px: 52, peso: destaca ? 700 : 500, color: destaca ? '#ffffff' : COLOR.grisSobreNavy, aire: -0.02,
  }, ancho)
  const interlinea = letra.px * 1.12
  const chica: Letra = { px: 32, peso: 400, color: COLOR.grisSobreNavy }
  const altoHcp = lado.hcp == null ? 0 : 50
  const primera = centro - (interlinea * (lineas.length - 1) + altoHcp) / 2
  lineas.forEach((l, i) => escribir(ctx, l, x, primera + interlinea * i, letra, alinea))
  if (lado.hcp != null) escribir(ctx, `HCP ${lado.hcp}`, x, primera + interlinea * (lineas.length - 1) + altoHcp, chica, alinea)
}

/** «■ 5 ganados   9 empates   3 ganados ■»: el cuadrado dice de quién es cada color de la tira. */
function dibujarCuentas(ctx: Ctx, duelo: DueloDeLaImagen, y: number) {
  const centro = y + ALTO_CUENTAS / 2
  const numero: Letra = { px: 46, peso: 700, color: COLOR.texto }
  const rotulo: Letra = { px: 30, peso: 400, color: COLOR.gris }
  const colores = coloresDe(duelo)
  const [CUADRO, AIRE] = [30, 14]
  const cuenta = (n: number, que: string, x: number) => {
    escribir(ctx, String(n), x, centro, numero)
    escribir(ctx, que, x + medir(ctx, String(n), numero) + 10, centro + 4, rotulo)
  }
  const ancho = (n: number, que: string) => medir(ctx, String(n), numero) + 10 + medir(ctx, que, rotulo)
  const ganados = (n: number) => (n === 1 ? 'ganado' : 'ganados')
  const [a, b] = duelo.lados
  cuadrado(ctx, MARGEN, centro - CUADRO / 2, CUADRO, 7, colores.a.fondo)
  cuenta(a.ganados, ganados(a.ganados), MARGEN + CUADRO + AIRE)
  const empates = duelo.empates === 1 ? 'empate' : 'empates'
  cuenta(duelo.empates, empates, CENTRO - ancho(duelo.empates, empates) / 2)
  cuadrado(ctx, DERECHA - CUADRO, centro - CUADRO / 2, CUADRO, 7, colores.b.fondo)
  cuenta(b.ganados, ganados(b.ganados), DERECHA - CUADRO - AIRE - ancho(b.ganados, ganados(b.ganados)))
}

function dibujarHoyos(ctx: Ctx, duelo: DueloDeLaImagen, y: number) {
  const colores = { ...coloresDe(duelo), empate: { fondo: COLOR.linea, letra: COLOR.gris } }
  const paso = (ANCHO - MARGEN * 2 - DUELO.casilla) / (HOYOS_POR_FILA - 1)
  duelo.hoyos.forEach((h, i) => {
    const x = MARGEN + paso * (i % HOYOS_POR_FILA)
    const arriba = y + DUELO.filaDeHoyos * Math.floor(i / HOYOS_POR_FILA)
    const { fondo, letra } = colores[h.gana ?? 'empate']
    const centro = x + DUELO.casilla / 2
    escribir(ctx, String(h.numero), centro, arriba + DUELO.numero / 2, { px: 27, peso: 400, color: COLOR.gris }, 'center')
    cuadrado(ctx, x, arriba + DUELO.numero, DUELO.casilla, 14, fondo)
    const inicial = h.gana ? duelo.lados[h.gana === 'a' ? 0 : 1].inicial : '='
    escribir(ctx, inicial, centro, arriba + DUELO.numero + DUELO.casilla / 2, { px: 34, peso: 700, color: letra }, 'center')
  })
}

export function dibujarDuelo(ctx: Ctx, duelo: DueloDeLaImagen, d: DisposicionDelDuelo) {
  rect(ctx, 0, d.y, ANCHO, d.alto, COLOR.navy)
  const centro = d.y + d.alto / 2
  const pareja = !duelo.lados.some(l => l.adelante)
  const marcador: Letra = { px: 124, peso: 700, color: COLOR.oro, aire: -0.045 }
  escribir(ctx, duelo.marcador, CENTRO, centro, marcador, 'center')
  const ancho = CENTRO - medir(ctx, duelo.marcador, marcador) / 2 - MARGEN - 32
  dibujarLado(ctx, duelo.lados[0], MARGEN, 'left', ancho, centro, pareja)
  dibujarLado(ctx, duelo.lados[1], DERECHA, 'right', ancho, centro, pareja)
  if (d.cuentasY != null) dibujarCuentas(ctx, duelo, d.cuentasY)
  if (d.hoyosY != null) dibujarHoyos(ctx, duelo, d.hoyosY)
}
