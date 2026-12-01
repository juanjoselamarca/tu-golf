// «Cambiar anotador» de la tarjeta de un grupo, desde el panel del organizador. El organizador elige entre los
// jugadores con cuenta de la salida (`cuentasDeLaSalida`) y él mismo («Tomar la tarjeta»: desde ahí anota o corrige). La RPC
// (`cambiarAnotadorDeGrupo`) recibe el anotador que el panel tenía a la vista: si otro cambio llegó antes, contesta
// 'cambio', el panel se recarga y la hoja lo dice.

import { useCallback, useEffect, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase'
import { cambiarAnotadorDeGrupo } from '@/lib/data/tournaments/cambiar-anotador'
import type { TarjetaDeGrupo } from '@/lib/data/tournaments/tarjetas-de-grupo'
import { isTeamFormat } from '@/golf/formats'
import { buildAnotadorDeTarjetaShare } from '@/golf/share/payload'
import { whatsappShareUrl } from '@/golf/share/whatsapp'
import { addToast } from '@/hooks/useToast'

/** Copy cuando otro cambio de anotador llegó antes que el de este panel. */
export const MENSAJE_OTRO_CAMBIO = 'Otro cambio llegó antes. Revisa quién anota ahora.'

/** Copy cuando se confirma en una hoja mientras el cambio de otro grupo todavía no vuelve. */
export function mensajeEsperaOtroGrupo(nombreDelGrupo: string): string {
  return `Espera: todavía se guarda el cambio de ${nombreDelGrupo}.`
}

/** Confirmación en la hoja cuando la tarjeta pasó a otra persona (no al organizador). */
export function textoListoAhoraAnota(nombre: string): string {
  return `Listo: ahora anota ${nombre}`
}

/** Título del aviso (toast) cuando el cambio de un grupo falla con su hoja ya cerrada (error definitivo). */
export function tituloCambioFallido(nombreDelGrupo: string): string {
  return `No se cambió el anotador de ${nombreDelGrupo}`
}

/** Título del aviso (toast) cuando el cambio no tuvo respuesta: pudo haber entrado, así que no afirma que no cambió. */
export function tituloSinSenal(nombreDelGrupo: string): string {
  return `Sin señal: revisa quién anota ${nombreDelGrupo}`
}

/**
 * El aviso (toast) cuando el cambio de un grupo no entró con su hoja ya cerrada. Sin respuesta no se sabe si entró:
 * se pide revisar quién anota, sin afirmar que no cambió.
 */
export function avisoDelCambioConLaHojaCerrada(
  nombreDelGrupo: string,
  sinRespuesta: boolean,
  mensaje: string,
): { type: 'warning' | 'error'; title: string; message?: string; duration: number } {
  return sinRespuesta
    ? { type: 'warning', title: tituloSinSenal(nombreDelGrupo), duration: 8000 }
    : { type: 'error', title: tituloCambioFallido(nombreDelGrupo), message: mensaje, duration: 8000 }
}

/**
 * Tras «Sin señal», una segunda recarga silenciosa a este plazo: el panel no tiene polling y la primera recarga puede
 * haber salido sin señal también; así muestra quién anota de verdad sin que el organizador toque nada.
 */
export const RELECTURA_SIN_SENAL_MS = 15_000

/**
 * El link de WhatsApp para avisarle al nuevo anotador: `wa.me/?text=` deja elegir el contacto (el panel no tiene su
 * teléfono). Sin código de tarjeta no hay a dónde mandarlo: null.
 */
export function linkDeWhatsappAlAnotador(nombre: string, grupo: string, codigo: string | null): string | null {
  if (!codigo) return null
  return whatsappShareUrl(buildAnotadorDeTarjetaShare({ nombre, grupo, codigo }))
}

/** Etiqueta del link de WhatsApp en la vista normal de la hoja: dice a quién va. */
export function textoMandarLinkA(nombre: string): string {
  return `Mandar link a ${nombre} por WhatsApp`
}

/**
 * El link de WhatsApp para el anotador que la tarjeta ya tiene (si no es el organizador), con su nombre: reabrir la
 * hoja recupera el link aunque la confirmación se haya cerrado. Sin nombre conocido no se arma (el mensaje lo nombra).
 */
export function whatsappDelAnotadorVigente(
  t: Pick<TarjetaDeGrupo, 'anotador' | 'cuentasDeLaSalida' | 'nombre' | 'codigo'>,
  userId: string | null,
): { nombre: string; url: string } | null {
  const vigente = t.anotador?.userId ?? null
  if (!vigente || vigente === userId) return null
  const nombre = t.cuentasDeLaSalida.find((c) => c.userId === vigente)?.nombre ?? t.anotador?.nombre ?? null
  const url = nombre ? linkDeWhatsappAlAnotador(nombre, t.nombre, t.codigo) : null
  return nombre && url ? { nombre, url } : null
}

/** La confirmación «Listo» de un cambio que entró a un jugador (no al organizador), con el link de WhatsApp. */
function envioHecho(t: TarjetaDeGrupo, anotadorUserId: string): EnvioCambioDeAnotador {
  const nombre = t.cuentasDeLaSalida.find((c) => c.userId === anotadorUserId)?.nombre ?? 'el nuevo anotador'
  return { estado: 'hecho', nombre, whatsapp: linkDeWhatsappAlAnotador(nombre, t.nombre, t.codigo) }
}

/** Lo que pasa al confirmar el cambio, dicho en la hoja antes de tocar el botón. */
export const ADVERTENCIA_SIN_ANOTADOR_FIJO =
  'Los jugadores dejan de anotar en sus teléfonos. No se puede deshacer: después solo puedes pasarle la tarjeta a otra persona.'
export const ADVERTENCIA_POR_EQUIPOS_SIN_ANOTADOR =
  'Desde ahora anota solo ese teléfono. No se puede deshacer: después solo puedes pasarle la tarjeta a otra persona.'
export const ADVERTENCIA_CON_ANOTADOR = 'El teléfono que anotaba deja de anotar.'
export const ADVERTENCIA_SIN_NADIE = 'Desde ahora anota solo ese teléfono.'

/**
 * La advertencia de la hoja. Sin anotador fijo el cambio es irreversible (la RPC no vuelve a «cada jugador anota su
 * fila»): se dice. `irreversible` para destacarla.
 */
export function advertenciaDelCambio(
  t: Pick<TarjetaDeGrupo, 'adminMode' | 'anotador' | 'formatoJuego'>,
): { texto: string; irreversible: boolean } {
  if (t.adminMode) return { texto: t.anotador ? ADVERTENCIA_CON_ANOTADOR : ADVERTENCIA_SIN_NADIE, irreversible: false }
  return isTeamFormat(t.formatoJuego)
    ? { texto: ADVERTENCIA_POR_EQUIPOS_SIN_ANOTADOR, irreversible: true }
    : { texto: ADVERTENCIA_SIN_ANOTADOR_FIJO, irreversible: true }
}

export interface OpcionDeAnotador {
  userId: string
  /** «Yo» para el organizador; el nombre del jugador para el resto. */
  nombre: string
  /** El otro grupo de la salida en que juega (null = juega en este, o es el organizador). */
  grupo: string | null
  esYo: boolean
  /** Ya anota la tarjeta: no se puede elegir. */
  anotaAhora: boolean
}

/**
 * A quiénes se les puede pasar la tarjeta: primero el organizador («Tomar la tarjeta»), después los jugadores con cuenta
 * de la salida, los del grupo primero (`cuentasDeLaSalida`; sin repetir al organizador si juega). Sin sesión, nadie.
 */
export function opcionesDeAnotador(
  tarjeta: Pick<TarjetaDeGrupo, 'cuentasDeLaSalida' | 'anotador'>,
  userId: string | null,
): OpcionDeAnotador[] {
  if (!userId) return []
  const vigente = tarjeta.anotador?.userId ?? null
  return [
    { userId, nombre: 'Yo', grupo: null, esYo: true, anotaAhora: vigente === userId },
    ...tarjeta.cuentasDeLaSalida
      .filter((c) => c.userId !== userId)
      .map((c) => ({ userId: c.userId, nombre: c.nombre, grupo: c.grupo, esYo: false, anotaAhora: vigente === c.userId })),
  ]
}

export type EnvioCambioDeAnotador =
  | { estado: 'listo' }
  | { estado: 'enviando' }
  /**
   * `mensaje` va dentro de la hoja (sin franjas). `pedido`: sin respuesta, el anotador que se pidió (el cambio pudo
   * haber entrado igual); si la recarga lo trae como anotador, es un éxito.
   */
  | { estado: 'aviso'; mensaje: string; pedido?: string }
  /** La tarjeta pasó a `nombre` (no al organizador): la hoja ofrece mandarle el link por WhatsApp. */
  | { estado: 'hecho'; nombre: string; whatsapp: string | null }

export interface UseCambiarAnotadorArgs {
  /** Las tarjetas que el panel muestra (la hoja lee siempre la versión vigente de la suya). */
  tarjetas: TarjetaDeGrupo[]
  /** El organizador (el que «Toma la tarjeta»): si la toma él, la hoja se cierra sin ofrecer WhatsApp. */
  userId: string | null
  /** La tarjeta cambió de anotador: el panel la actualiza sin recargar. */
  onCambiado: (grupoId: string, anotadorUserId: string) => void
  /** Lo que el panel ve puede estar viejo (otro cambio, tarjeta cerrada, sin señal): recargar sin tapar la lista. */
  onDesactualizado: () => void
}

export interface UseCambiarAnotadorReturn {
  /** La tarjeta de la hoja abierta; null = hoja cerrada (o el grupo ya no está). */
  tarjeta: TarjetaDeGrupo | null
  elegido: string | null
  envio: EnvioCambioDeAnotador
  abrir: (grupoId: string) => void
  cerrar: () => void
  elegir: (userId: string) => void
  confirmar: () => Promise<void>
}

export function useCambiarAnotador({ tarjetas, userId, onCambiado, onDesactualizado }: UseCambiarAnotadorArgs): UseCambiarAnotadorReturn {
  const [grupoId, setGrupoId] = useState<string | null>(null)
  const [elegido, setElegido] = useState<string | null>(null)
  const [envio, setEnvio] = useState<EnvioCambioDeAnotador>({ estado: 'listo' })
  // El grupo de la hoja abierta, al día aunque el envío se haya lanzado con otro render: la respuesta de un envío solo
  // toca la hoja si sigue abierta la del mismo grupo (cerrar A y abrir B mientras A viaja no le pinta a B lo de A).
  const abierto = useRef<string | null>(null)
  // El envío en vuelo (uno a la vez): un doble toque con guante no manda dos cambios (el segundo volvería 'cambio').
  const enVuelo = useRef<{ grupoId: string; nombre: string } | null>(null)
  // El último cambio sin respuesta: sobrevive a cerrar y reabrir la hoja (la recarga puede traerlo hecho después).
  // `esperado`: el anotador que el panel veía al pedirlo (si después anota otra persona, el aviso ya no corresponde).
  const sinSenal = useRef<{ grupoId: string; pedido: string; esperado: string | null; mensaje: string } | null>(null)
  // La segunda recarga tras «Sin señal» (una a la vez; se cancela al desmontar y no se programa ya desmontado).
  const relectura = useRef<ReturnType<typeof setTimeout> | null>(null)
  const montado = useRef(false)
  const recargar = useRef(onDesactualizado)
  useEffect(() => { recargar.current = onDesactualizado }, [onDesactualizado])
  // Las tarjetas vigentes para `abrir` (decide con la versión que el panel muestra, sin depender de un render).
  const tarjetasVigentes = useRef(tarjetas)
  useEffect(() => { tarjetasVigentes.current = tarjetas }, [tarjetas])
  useEffect(() => {
    montado.current = true
    return () => {
      montado.current = false
      if (relectura.current) clearTimeout(relectura.current)
    }
  }, [])
  const releerMasTarde = useCallback(() => {
    if (!montado.current) return
    if (relectura.current) clearTimeout(relectura.current)
    relectura.current = setTimeout(() => { relectura.current = null; recargar.current() }, RELECTURA_SIN_SENAL_MS)
  }, [])

  const tarjeta = grupoId ? tarjetas.find((t) => t.grupoId === grupoId) ?? null : null

  // El cambio entró (la RPC dijo ok, o tras «Sin señal» la tarjeta ya trae al elegido): si la tomó el organizador se
  // cierra la hoja; si se la pasó a otro, la hoja confirma y ofrece mandarle el link.
  const terminar = useCallback((t: TarjetaDeGrupo, anotadorUserId: string) => {
    if (sinSenal.current?.grupoId === t.grupoId) sinSenal.current = null
    setElegido(null)
    if (anotadorUserId === userId) {
      abierto.current = null
      setGrupoId(null)
      setEnvio({ estado: 'listo' })
      return
    }
    setEnvio(envioHecho(t, anotadorUserId))
  }, [userId])

  // Tras «Sin señal» la recarga muestra que el cambio sí entró: no se queda diciendo «Sin señal». Se compara con lo
  // pedido (guardado en el envío), no con la elección de la hoja, que reabrir borra.
  const vigente = tarjeta?.anotador?.userId ?? null
  const pedidoQueEntro = envio.estado === 'aviso' && envio.pedido && vigente === envio.pedido ? envio.pedido : null
  useEffect(() => {
    if (tarjeta && pedidoQueEntro) terminar(tarjeta, pedidoQueEntro)
  }, [tarjeta, pedidoQueEntro, terminar])

  const abrir = useCallback((id: string) => {
    abierto.current = id
    setGrupoId(id)
    // Reabrir la hoja del grupo cuyo cambio todavía viaja: se ve que se está guardando. La de un cambio sin respuesta
    // vuelve con su aviso y lo pedido elegido (reintentar es un toque; si la recarga lo trae, es un éxito).
    const viaja = enVuelo.current?.grupoId === id
    let pendiente = !viaja && sinSenal.current?.grupoId === id ? sinSenal.current : null
    // Se decide aquí con la tarjeta que el panel ya tiene, no en el efecto de éxito: si la recarga ya trajo lo pedido,
    // reponer el aviso haría que ese efecto cerrara la hoja recién abierta (el toque no haría nada).
    const t = tarjetasVigentes.current.find((x) => x.grupoId === id) ?? null
    if (pendiente && t) {
      const anotaAhora = t.anotador?.userId ?? null
      if (anotaAhora === pendiente.pedido) {
        // El cambio sin respuesta sí entró: si lo tomó el organizador, la hoja abre normal; si fue a un jugador, abre en
        // la confirmación con el link de WhatsApp.
        sinSenal.current = null
        setElegido(null)
        setEnvio(pendiente.pedido === userId ? { estado: 'listo' } : envioHecho(t, pendiente.pedido))
        return
      }
      // Ya anota otra persona (otro cambio llegó después): el aviso guardado no corresponde.
      if (anotaAhora !== pendiente.esperado) { sinSenal.current = null; pendiente = null }
    }
    setElegido(pendiente ? pendiente.pedido : null)
    setEnvio(viaja ? { estado: 'enviando' }
      : pendiente ? { estado: 'aviso', mensaje: pendiente.mensaje, pedido: pendiente.pedido }
        : { estado: 'listo' })
  }, [userId])

  const cerrar = useCallback(() => {
    // Se cierra tras un aviso: lo que el panel muestra puede estar viejo.
    if (envio.estado === 'aviso') onDesactualizado()
    abierto.current = null
    setGrupoId(null)
    setElegido(null)
    setEnvio({ estado: 'listo' })
  }, [envio.estado, onDesactualizado])

  const elegir = useCallback((userId: string) => {
    setElegido(userId)
    setEnvio((e) => (e.estado === 'enviando' ? e : { estado: 'listo' }))
  }, [])

  const confirmar = useCallback(async () => {
    if (!tarjeta || !elegido) return
    const enCurso = enVuelo.current
    if (enCurso) {
      // Otro toque mientras viaja un cambio: nunca en silencio.
      setEnvio(enCurso.grupoId === tarjeta.grupoId ? { estado: 'enviando' } : { estado: 'aviso', mensaje: mensajeEsperaOtroGrupo(enCurso.nombre) })
      return
    }
    // Lo pedido sin respuesta ya anota (el cambio sí entró), o se eligió al que ya anota: éxito, sin volver a llamar.
    if (pedidoQueEntro) { terminar(tarjeta, pedidoQueEntro); return }
    if (elegido === vigente) { terminar(tarjeta, elegido); return }
    const grupo = tarjeta.grupoId
    // Lo pedido, capturado antes del await: la hoja puede cerrarse y reabrirse (y borrar la elección) mientras viaja.
    const pedido = elegido
    if (sinSenal.current?.grupoId === grupo) sinSenal.current = null
    enVuelo.current = { grupoId: grupo, nombre: tarjeta.nombre }
    setEnvio({ estado: 'enviando' })
    const esLaHoja = () => abierto.current === grupo
    try {
      const r = await cambiarAnotadorDeGrupo(createClient(), grupo, pedido, vigente)
      if (r.estado === 'ok') {
        onCambiado(grupo, r.anotador)
        if (esLaHoja()) terminar(tarjeta, r.anotador)
        return
      }
      // Cualquier error: lo que el panel muestra puede estar viejo (otro cambio, cerrada, demo, el grupo ya no está, o
      // sin señal un cambio que sí entró). La recarga es silenciosa: no tapa la lista.
      onDesactualizado()
      const mensaje = r.estado === 'cambio' ? MENSAJE_OTRO_CAMBIO : r.mensaje
      const sinRespuesta = r.estado === 'error' && r.motivo === 'sin_respuesta'
      if (sinRespuesta) {
        // No se sabe si entró: se recuerda lo pedido (reabrir la hoja lo retoma) y se relee otra vez más tarde.
        sinSenal.current = { grupoId: grupo, pedido, esperado: vigente, mensaje }
        releerMasTarde()
      }
      if (!esLaHoja()) {
        // La hoja ya se cerró (o es la de otro grupo): el error no se pierde en silencio.
        addToast(avisoDelCambioConLaHojaCerrada(tarjeta.nombre, sinRespuesta, mensaje))
        return
      }
      // Sin señal se conserva la elección: reintentar es un toque (si el primero sí entró, la RPC lo dice con 'cambio'
      // y el vigente igual al pedido, que cuenta como ok).
      if (!sinRespuesta) setElegido(null)
      setEnvio(sinRespuesta ? { estado: 'aviso', mensaje, pedido } : { estado: 'aviso', mensaje })
    } finally {
      enVuelo.current = null
      // La hoja de otro grupo que pidió esperar ya puede confirmar.
      if (!esLaHoja()) setEnvio((e) => (e.estado === 'aviso' && e.mensaje === mensajeEsperaOtroGrupo(tarjeta.nombre) ? { estado: 'listo' } : e))
    }
  }, [tarjeta, elegido, vigente, pedidoQueEntro, onCambiado, onDesactualizado, terminar, releerMasTarde])

  return { tarjeta, elegido, envio, abrir, cerrar, elegir, confirmar }
}
