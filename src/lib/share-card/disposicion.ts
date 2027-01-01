// Dónde va cada bloque de la imagen (puro): la tabla ocupa lo que necesita y la foto, todo el resto.
import type { DueloDeLaImagen, FilaDeLaImagen, ImagenDelResultado, MitadDeLaImagen } from '@/golf/share/imagen-del-resultado'
import {
  ALTO, ALTO_CABECERA, ALTO_CUENTAS, ALTO_FILA, ALTO_FILA_DOBLE, ALTO_FRANJA, ALTO_GANADOR, ALTO_GANADOR_DOBLE,
  ALTO_GANADOR_EMPATADO, ALTO_TITULOS, DUELO, FOTO_MINIMA, HOYOS_POR_FILA, PIE, TARJETA,
} from './estilo'

/** `tarjeta`: manda la tabla. `foto`: manda la foto y los demás van en una sola franja. */
export type VarianteDeImagen = 'tarjeta' | 'foto'

export interface FilaUbicada {
  fila: FilaDeLaImagen
  y: number
  alto: number
  /** Cuánto se achicó la letra (1 = tamaño normal). */
  escala: number
}

export interface DisposicionDelDuelo {
  y: number
  alto: number
  /** Hoyos ganados y empatados, y la tira hoyo a hoyo: solo en la imagen en que manda el resultado. */
  cuentasY: number | null
  hoyosY: number | null
}

export interface Disposicion {
  foto: { y: number; alto: number }
  titulosY: number
  filas: FilaUbicada[]
  /** Los que no ganaron, juntos en una franja (solo en `foto`). */
  franja: { y: number; filas: FilaDeLaImagen[] } | null
  /** Dónde parte la tarjeta hoyo a hoyo, si va. */
  tarjetaY: number | null
  duelo: DisposicionDelDuelo | null
}

const esDoble = (f: FilaDeLaImagen) => f.nombres.length > 1 || f.detalle != null

function altoDe(f: FilaDeLaImagen, empatados: boolean): number {
  if (esDoble(f)) return f.gana && !empatados ? ALTO_GANADOR_DOBLE : ALTO_FILA_DOBLE
  return !f.gana ? ALTO_FILA : empatados ? ALTO_GANADOR_EMPATADO : ALTO_GANADOR
}

/** Sin par (ronda sin cancha) la tarjeta no reserva ese renglón. */
export const renglonesDe = (m: MitadDeLaImagen): number => (m.par != null ? 2 : 1)
export const altoDeMitad = (m: MitadDeLaImagen): number => TARJETA.aire + TARJETA.renglon * renglonesDe(m) + TARJETA.score

function disponerDuelo(duelo: DueloDeLaImagen, variante: VarianteDeImagen): Disposicion {
  const conHoyos = variante === 'tarjeta'
  const alto = conHoyos ? DUELO.alto : DUELO.altoConFoto
  const altoHoyos = conHoyos ? ALTO_CUENTAS + Math.ceil(duelo.hoyos.length / HOYOS_POR_FILA) * DUELO.filaDeHoyos + PIE : 0
  const altoFoto = ALTO - ALTO_CABECERA - ALTO_TITULOS - alto - altoHoyos
  const titulosY = ALTO_CABECERA + altoFoto
  const y = titulosY + ALTO_TITULOS
  return {
    foto: { y: ALTO_CABECERA, alto: altoFoto }, titulosY, filas: [], franja: null, tarjetaY: null,
    duelo: { y, alto, cuentasY: conHoyos ? y + alto : null, hoyosY: conHoyos ? y + alto + ALTO_CUENTAS : null },
  }
}

export function disponer(imagen: ImagenDelResultado, variante: VarianteDeImagen): Disposicion {
  if (imagen.duelo) return disponerDuelo(imagen.duelo, variante)
  const ganan = imagen.filas.filter(f => f.gana)
  // Sin nadie que destacar (o todos empatados) no hay «los demás»: van todas las filas.
  const enFranja = variante === 'foto' && ganan.length > 0 ? imagen.filas.filter(f => !f.gana) : []
  const conFila = enFranja.length > 0 ? ganan : imagen.filas
  const conTarjeta = variante === 'tarjeta' && imagen.tarjeta != null

  const empatados = ganan.length > 1
  const altos = conFila.map(f => altoDe(f, empatados))
  const total = altos.reduce((t, a) => t + a, 0)
  // Si lo último es una fila navy, llega al borde: un filo blanco debajo se ve como un error.
  const pie = enFranja.length === 0 && !conTarjeta && conFila[conFila.length - 1]?.gana ? 0 : PIE
  const fijo = ALTO_CABECERA + ALTO_TITULOS + pie
    + (enFranja.length > 0 ? ALTO_FRANJA : 0)
    + (conTarjeta ? (imagen.tarjeta ?? []).reduce((t, m) => t + altoDeMitad(m), 0) : 0)
  const cabe = Math.min(1, (ALTO - fijo - FOTO_MINIMA) / total)
  // Varias filas en la imagen de la foto: más bajas, o no se distingue de la otra.
  const escala = variante === 'foto' && conFila.length > 1 ? Math.min(cabe, 0.8) : cabe

  const alturas = altos.map(a => Math.round(a * escala))
  const altoFoto = ALTO - fijo - alturas.reduce((t, a) => t + a, 0)
  const titulosY = ALTO_CABECERA + altoFoto
  let y = titulosY + ALTO_TITULOS
  const filas = conFila.map((fila, i): FilaUbicada => {
    const ubicada = { fila, y, alto: alturas[i], escala }
    y += alturas[i]
    return ubicada
  })
  return {
    foto: { y: ALTO_CABECERA, alto: altoFoto },
    titulosY,
    filas,
    franja: enFranja.length > 0 ? { y, filas: enFranja } : null,
    tarjetaY: conTarjeta ? y : null,
    duelo: null,
  }
}
