// src/golf/torneo/opciones-de-hoyos.ts
//
// FUENTE ÚNICA del selector «Hoyos» del organizador (crear torneo, rondas, «Editar torneo» y el panel): qué
// combinaciones de cantidad de hoyos y hoyo de salida puede elegir un torneo, con qué texto, y qué valor queda guardado.
// El texto es la jerga de la cancha («Front 9 · Out» / «Back 9 · In», `etiquetaDeLosHoyos` estilo 'jerga'): antes crear
// decía eso y el editor y las rondas «Hoyos 1-9 / Hoyos 10-18», dos nombres para lo mismo (foto de Juanjo, 18-dic).
// La regla de salida es la del motor (`puedeSalirPorElDiez`, `hoyoDeSalidaEfectivo`): el organizador ve el Back 9 solo
// cuando el inicio, la tarjeta, el hándicap y el en vivo de verdad juegan 10-18.

import { etiquetaDeLosHoyos, NOMBRE_DEL_NUEVE } from './dos-formatos'
import { hoyoDeSalidaEfectivo, puedeSalirPorElDiez, type HoyoDeSalidaDelTorneo } from './tarjeta-del-grupo'

/** Una opción del selector: lo que se guarda (`hole_count`, `hoyo_inicio`) y lo que se lee. */
export interface OpcionDeHoyos {
  /** Valor estable del `<option>` («18», «9», «9-10»). */
  valor: string
  holeCount: 9 | 18
  hoyoInicio: HoyoDeSalidaDelTorneo
  /** «18 hoyos», «Front 9 · Out», «Back 9 · In». */
  label: string
}

function opcion(holeCount: 9 | 18, hoyoInicio: HoyoDeSalidaDelTorneo, formato: string | null | undefined): OpcionDeHoyos {
  return {
    valor: hoyoInicio === 10 ? `${holeCount}-10` : String(holeCount),
    holeCount,
    hoyoInicio,
    label: etiquetaDeLosHoyos({ hole_count: holeCount, hoyo_inicio: hoyoInicio, formato_juego: formato ?? null, format: null }, 'jerga'),
  }
}

/**
 * Opciones del selector para un formato (el RESUELTO, `resolveFormatoJuego`).
 *
 * Ronda 1 (`salidaDelTorneo` sin pasar): 18 y 9 por el 1, y el Back 9 si un torneo de 9 de ese formato puede salir
 * por el 10 (bola compartida: scramble, foursome). Ahí se ELIGE la salida (`tournaments.hoyo_inicio`).
 *
 * Rondas siguientes (`salidaDelTorneo` = la salida efectiva de la ronda 1): no se elige salida, la hereda. El motor
 * aplica la salida del torneo a toda ronda de 9 (`hoyosDeLaRondaDelTorneo` en `/api/game`), así que su «9» se rotula
 * con ella: si la ronda 1 sale por el 10, el 9 de la ronda 2 dice «Back 9 · In», que es lo que se juega.
 */
export function opcionesDeHoyosDelTorneo(
  formato: string | null | undefined,
  salidaDelTorneo?: HoyoDeSalidaDelTorneo,
): OpcionDeHoyos[] {
  if (salidaDelTorneo !== undefined) {
    return [opcion(18, 1, formato), opcion(9, hoyoDeSalidaEfectivo(salidaDelTorneo, 9, formato), formato)]
  }
  const opciones = [opcion(18, 1, formato), opcion(9, 1, formato)]
  if (puedeSalirPorElDiez(9, formato)) opciones.push(opcion(9, 10, formato))
  return opciones
}

/**
 * La opción que corresponde a lo guardado. Pasa por `hoyoDeSalidaEfectivo`: un 10 guardado en un torneo que ya no
 * puede salir por el 10 (cambió a 18 o a match play) se muestra como lo que de verdad juega, por el 1.
 */
export function opcionDeHoyosActual(
  holeCount: number | null | undefined,
  hoyoInicio: unknown,
  formato: string | null | undefined,
  salidaDelTorneo?: HoyoDeSalidaDelTorneo,
): OpcionDeHoyos {
  const n: 9 | 18 = holeCount === 9 ? 9 : 18
  return opcion(n, hoyoDeSalidaEfectivo(salidaDelTorneo ?? hoyoInicio, n, formato), formato)
}

/** La opción de un valor del `<option>`; un valor desconocido cae a 18 hoyos (el default del torneo). */
export function opcionDeHoyosPorValor(
  valor: string,
  formato: string | null | undefined,
  salidaDelTorneo?: HoyoDeSalidaDelTorneo,
): OpcionDeHoyos {
  return opcionesDeHoyosDelTorneo(formato, salidaDelTorneo).find((o) => o.valor === valor) ?? opcion(18, 1, formato)
}

/**
 * «¿Qué nueve?» del paso «Cancha» de crear torneo: los dos nueves siempre a la vista (el formato todavía puede cambiar en
 * el paso siguiente), con el mismo nombre que el resto del selector y si el formato de ahora lo puede jugar.
 */
export function nuevesParaElegir(formato: string | null | undefined): Array<{ hoyoInicio: HoyoDeSalidaDelTorneo; label: string; posible: boolean }> {
  return ([1, 10] as const).map((h) => ({ hoyoInicio: h, label: NOMBRE_DEL_NUEVE[h], posible: h === 1 || puedeSalirPorElDiez(9, formato) }))
}
