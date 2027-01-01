// Match play en la imagen: uno a cada lado y el resultado al medio, como la vista del espectador (Juanjo, 31-dic-2026).
import { esColaDelApellido } from '@/lib/iniciales'
import { esConjuncionDeApellidos, esParticulaDeApellido } from '@/lib/particulas-de-apellido'
import type { DueloDeLaImagen } from '@/golf/share/imagen-del-resultado'
import type { DisposicionDelDuelo } from './disposicion'
import { ALTO_CUENTAS, ANCHO, COLOR, DUELO, HOYOS_POR_FILA, MARGEN } from './estilo'
import { cuadrado, rect, type Ctx } from './lienzo'
import { acortarNombre, escribir, letraQueCabe, medir, recortar, type Letra } from './texto'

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

/** Un corte que no separa «de la» de su apellido ni deja el «Sr.» solo abajo. */
const corteLimpio = (arriba: readonly string[], abajo: readonly string[]): boolean => {
  const ultima = arriba[arriba.length - 1]
  return !esParticulaDeApellido(ultima) && !esConjuncionDeApellidos(ultima) && !abajo.every(esColaDelApellido)
}

/** Un nombre en dos líneas parejas («Juan Ignacio» / «Undurraga»): al frente de otro no cabe en una. */
function enDosLineas(ctx: Ctx, nombre: string, letra: Letra, ancho: number): { lineas: string[]; px: number } {
  const minimo = Math.round(letra.px * 0.72)
  const largo = (lineas: readonly string[]) => Math.max(...lineas.map(l => medir(ctx, l, letra)))
  const partir = (palabras: readonly string[]): string[] => {
    const cortes = palabras.slice(1).map((_, i) => [palabras.slice(0, i + 1), palabras.slice(i + 1)])
      .filter(([arriba, abajo]) => corteLimpio(arriba, abajo))
      .map(([arriba, abajo]) => [arriba.join(' '), abajo.join(' ')])
    // Sin corte limpio («Pancho Sr.», «Jugador 1») va en una línea.
    if (cortes.length === 0) return [palabras.join(' ')]
    return cortes.reduce((mejor, l) => (largo(l) < largo(mejor) ? l : mejor))
  }
  const lineas = partir(acortarNombre(nombre, p => largo(partir(p)) * (minimo / letra.px) <= ancho))
  return { lineas, px: Math.min(...lineas.map(l => letraQueCabe(ctx, l, letra, ancho, Math.round(letra.px * 0.55)).px)) }
}

function dibujarLados(ctx: Ctx, lados: DueloDeLaImagen['lados'], ancho: number, centro: number) {
  const pareja = !lados.some(l => l.adelante)
  const letras = lados.map((l): Letra => l.adelante || pareja
    ? { px: 52, peso: 700, color: '#ffffff', aire: -0.02 }
    : { px: 52, peso: 500, color: COLOR.grisSobreNavy, aire: -0.02 })
  const nombres = lados.map((l, i) => enDosLineas(ctx, l.nombre, letras[i], ancho))
  // El mismo tamaño para los dos: uno más grande que el otro se lee como ganador.
  const px = Math.min(...nombres.map(n => n.px))
  const interlinea = px * 1.12
  lados.forEach((lado, i) => {
    const [x, alinea] = i === 0 ? [MARGEN, 'left'] as const : [DERECHA, 'right'] as const
    const letra = { ...letras[i], px }
    const { lineas } = nombres[i]
    const altoDetalle = lado.detalle ? 50 : 0
    const primera = centro - (interlinea * (lineas.length - 1) + altoDetalle) / 2
    lineas.forEach((l, n) => escribir(ctx, recortar(ctx, l, letra, ancho), x, primera + interlinea * n, letra, alinea))
    if (lado.detalle) {
      escribir(ctx, lado.detalle, x, primera + interlinea * (lineas.length - 1) + altoDetalle, { px: 32, peso: 400, color: COLOR.grisSobreNavy }, alinea)
    }
  })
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
  const marcador: Letra = { px: 124, peso: 700, color: COLOR.oro, aire: -0.045 }
  escribir(ctx, duelo.marcador, CENTRO, centro, marcador, 'center')
  const ancho = CENTRO - medir(ctx, duelo.marcador, marcador) / 2 - MARGEN - 32
  dibujarLados(ctx, duelo.lados, ancho, centro)
  if (d.cuentasY != null) dibujarCuentas(ctx, duelo, d.cuentasY)
  if (d.hoyosY != null) dibujarHoyos(ctx, duelo, d.hoyosY)
}
