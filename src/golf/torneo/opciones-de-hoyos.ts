// src/golf/torneo/opciones-de-hoyos.ts
//
// FUENTE ÚNICA del selector «Hoyos» del organizador (borrador y «Editar torneo»): qué combinaciones de cantidad de
// hoyos y hoyo de salida puede elegir un torneo, con qué texto, y qué valor queda guardado. El texto es el mismo de la
// portada (`etiquetaDeLosHoyos`) y la regla de salida es la del motor (`puedeSalirPorElDiez`, `hoyoDeSalidaEfectivo`):
// el organizador ve «Hoyos 10-18» solo cuando el inicio, la tarjeta, el hándicap y el en vivo de verdad juegan 10-18.

import { etiquetaDeLosHoyos } from './dos-formatos'
import { hoyoDeSalidaEfectivo, puedeSalirPorElDiez, type HoyoDeSalidaDelTorneo } from './tarjeta-del-grupo'

/** Una opción del selector: lo que se guarda (`hole_count`, `hoyo_inicio`) y lo que se lee. */
export interface OpcionDeHoyos {
  /** Valor estable del `<option>` («18», «9», «9-10»). */
  valor: string
  holeCount: 9 | 18
  hoyoInicio: HoyoDeSalidaDelTorneo
  /** «18 hoyos», «Hoyos 1-9», «Hoyos 10-18». */
  label: string
}

function opcion(holeCount: 9 | 18, hoyoInicio: HoyoDeSalidaDelTorneo, formato: string | null | undefined): OpcionDeHoyos {
  return {
    valor: hoyoInicio === 10 ? `${holeCount}-10` : String(holeCount),
    holeCount,
    hoyoInicio,
    label: etiquetaDeLosHoyos({ hole_count: holeCount, hoyo_inicio: hoyoInicio, formato_juego: formato ?? null }),
  }
}

/**
 * Opciones del selector para un formato (el RESUELTO, `resolveFormatoJuego`). Siempre 18 y 9 por el 1; «Hoyos 10-18»
 * solo si un torneo de 9 de ese formato puede salir por el 10 (bola compartida: scramble, foursome) y es la ronda 1:
 * la salida es del torneo (`tournaments.hoyo_inicio`) y las rondas siguientes no la guardan.
 */
export function opcionesDeHoyosDelTorneo(formato: string | null | undefined, esPrimeraRonda = true): OpcionDeHoyos[] {
  const opciones = [opcion(18, 1, formato), opcion(9, 1, formato)]
  if (esPrimeraRonda && puedeSalirPorElDiez(9, formato)) opciones.push(opcion(9, 10, formato))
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
  esPrimeraRonda = true,
): OpcionDeHoyos {
  const n: 9 | 18 = holeCount === 9 ? 9 : 18
  return opcion(n, esPrimeraRonda ? hoyoDeSalidaEfectivo(hoyoInicio, n, formato) : 1, formato)
}

/** La opción de un valor del `<option>`; un valor desconocido cae a 18 hoyos (el default del torneo). */
export function opcionDeHoyosPorValor(valor: string, formato: string | null | undefined, esPrimeraRonda = true): OpcionDeHoyos {
  return opcionesDeHoyosDelTorneo(formato, esPrimeraRonda).find((o) => o.valor === valor) ?? opcion(18, 1, formato)
}
