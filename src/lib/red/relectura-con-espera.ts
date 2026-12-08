/**
 * Relectura con espera creciente y tope, que se REARMA cuando vuelve la señal o la pantalla (Fable #1031, 3ª vuelta).
 *
 * Caso: el scorer abrió una copa de 9 sin poder leer la escala del HCP visible (falla de señal). Relee con las esperas
 * que le den (`esperaParaReleerLaEscala`: 15, 30 y 60 s, tope de cinco). Si se agotan con el teléfono sin red o en el
 * bolsillo, quedaría a 18 hasta recargar: `rearmar()` (eventos `online` y `visibilitychange`) la revive.
 * Rearmar nunca POSPONE (P2 de #1031): con una espera ya armada no hace nada (`visibilitychange` dispara seguido y cada
 * reinicio alejaba la lectura); agotada, lee de inmediato y sigue con las esperas desde ahí. Solo si todavía falta leer
 * y sin pisar una lectura en vuelo.
 */
export interface RelecturaConEspera {
  /** Empieza (o reinicia) desde el intento 0. */
  iniciar(): void
  /** Si todavía falta leer y la serie se agotó, o la espera armada ya venció sin disparar (timers congelados en
   *  segundo plano), lee YA y sigue con las esperas. Con una espera en curso, en vuelo o terminada, nada: nunca
   *  pospone la próxima lectura. */
  rearmar(): void
  /** Cancela todo (desmontaje). */
  cancelar(): void
}

export function crearRelecturaConEspera(opciones: {
  /** Espera antes del intento `n` (0, 1, …); null = no hay más intentos. */
  espera: (intento: number) => number | null
  /** Lee; devuelve true si hay que volver a intentar (falla de señal), false si terminó (bien o falla permanente). */
  leer: () => Promise<boolean>
}): RelecturaConEspera {
  let timer: ReturnType<typeof setTimeout> | null = null
  let pendiente = false
  let enVuelo = false
  let vivo = true
  let generacion = 0
  // La espera armada: a qué intento corresponde y cuándo vence (reloj de pared). Con el teléfono en el bolsillo el
  // navegador congela los timers: la espera puede estar vencida sin haber disparado.
  let intentoArmado = 0
  let venceEn = 0

  /** `msForzado`: espera fija para este intento (0 = ya); los siguientes siguen con `espera`. */
  const programar = (intento: number, msForzado?: number) => {
    const ms = msForzado ?? opciones.espera(intento)
    if (ms == null) return // agotada: queda `pendiente` para que `rearmar` la reviva
    const gen = generacion
    intentoArmado = intento
    venceEn = Date.now() + ms
    timer = setTimeout(async () => {
      timer = null
      if (!vivo || gen !== generacion) return
      enVuelo = true
      let otraVez = false
      try {
        otraVez = await opciones.leer()
      } finally {
        enVuelo = false
      }
      if (!vivo) return
      if (gen !== generacion) {
        // Se rearmó mientras leía: si esta lectura terminó bien, ya no falta nada.
        if (!otraVez) { pendiente = false; generacion += 1; if (timer) { clearTimeout(timer); timer = null } }
        return
      }
      if (otraVez) programar(intento + 1)
      else pendiente = false
    }, ms)
  }

  const reiniciar = () => {
    generacion += 1
    if (timer) { clearTimeout(timer); timer = null }
    pendiente = true
    programar(0)
  }

  return {
    iniciar: reiniciar,
    rearmar() {
      if (!vivo || !pendiente || enVuelo) return
      if (timer) {
        // Espera en curso: nunca se pospone. Si ya venció sin disparar (timers congelados en segundo plano), lee ya.
        if (Date.now() < venceEn) return
        clearTimeout(timer); timer = null
        generacion += 1
        programar(intentoArmado, 0)
        return
      }
      // Agotada: lee ya; si vuelve a fallar por señal, sigue con la espera del intento 1.
      generacion += 1
      programar(0, 0)
    },
    cancelar() {
      vivo = false
      if (timer) { clearTimeout(timer); timer = null }
    },
  }
}
