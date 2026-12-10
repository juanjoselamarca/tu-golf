// «Cambiar anotador» de la tarjeta de un grupo, desde el panel del organizador. El organizador elige entre los
// jugadores con cuenta de la salida (`cuentasDeLaSalida`), él mismo («Tomar la tarjeta»: desde ahí anota o corrige) u
// otra cuenta de Golfers+ que no juegue, con el buscador (si al anotador se le acabó la batería: `elegirOtro`). La RPC
// (`cambiarAnotadorDeGrupo`) recibe el anotador que el panel tenía a la vista: si otro cambio llegó antes, contesta
// 'cambio', el panel se recarga y la hoja lo dice.

import { useCallback, useEffect, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase'
import { cambiarAnotadorDeGrupo } from '@/lib/data/tournaments/cambiar-anotador'
import { motivoParaNoAnotarLaTarjeta, type TarjetaDeGrupo } from '@/lib/data/tournaments/tarjetas-de-grupo'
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

/**
 * El nombre de quien pasa a anotar: el de la salida si juega en ella; si no, el que se eligió con el buscador
 * (`nombreDeOtro`) o el que el panel ya tiene del anotador vigente. Último recurso: «el nuevo anotador».
 */
export function nombreDelNuevoAnotador(
  t: Pick<TarjetaDeGrupo, 'cuentasDeLaSalida' | 'anotador'>,
  anotadorUserId: string,
  nombreDeOtro?: string | null,
): string {
  return t.cuentasDeLaSalida.find((c) => c.userId === anotadorUserId)?.nombre
    ?? nombreDeOtro
    ?? (t.anotador?.userId === anotadorUserId ? t.anotador.nombre : null)
    ?? 'el nuevo anotador'
}

/** La confirmación «Listo» de un cambio que entró a otra persona (no al organizador), con el link de WhatsApp. */
function envioHecho(t: TarjetaDeGrupo, anotadorUserId: string, nombreDeOtro?: string | null): EnvioCambioDeAnotador {
  const nombre = nombreDelNuevoAnotador(t, anotadorUserId, nombreDeOtro)
  return { estado: 'hecho', nombre, whatsapp: linkDeWhatsappAlAnotador(nombre, t.nombre, t.codigo) }
}

/**
 * Qué pasó con un cambio sin respuesta según quién anota ahora la tarjeta: 'entro' (anota lo pedido), 'vigente' (sigue
 * el que se veía al pedirlo: el aviso vale, reintentar es seguro) u 'obsoleto' (anota otra persona: otro cambio llegó
 * después y reintentar le quitaría la tarjeta sin que el organizador lo sepa). Una sola regla para reabrir la hoja, para
 * la recarga con la hoja abierta y para el toque de reintentar.
 */
export function estadoDelSinSenal(
  pendiente: { pedido: string; esperado: string | null },
  anotaAhora: string | null,
): 'entro' | 'vigente' | 'obsoleto' {
  if (anotaAhora === pendiente.pedido) return 'entro'
  return anotaAhora === pendiente.esperado ? 'vigente' : 'obsoleto'
}

/**
 * La hoja tras un cambio sin respuesta que sí entró: si lo tomó el organizador abre normal (ya dice «Anotas tú»); si fue
 * a un jugador, en la confirmación con el link de WhatsApp. No cierra la hoja: no viene de un toque.
 */
function envioTrasEntrar(t: TarjetaDeGrupo, pedido: string, userId: string | null, nombreDeOtro?: string | null): EnvioCambioDeAnotador {
  return pedido === userId ? { estado: 'listo' } : envioHecho(t, pedido, nombreDeOtro)
}

/** Lo que pasa al confirmar el cambio, dicho en la hoja antes de tocar el botón. */
export const ADVERTENCIA_SIN_ANOTADOR_FIJO =
  'Los jugadores dejan de anotar en sus teléfonos: desde ahora anota solo ese. Puedes pasarle la tarjeta a otra persona cuando quieras.'
export const ADVERTENCIA_POR_EQUIPOS_SIN_ANOTADOR =
  'Desde ahora anota solo ese teléfono. Puedes pasarle la tarjeta a otra persona cuando quieras.'
export const ADVERTENCIA_CON_ANOTADOR = 'El teléfono que anotaba deja de anotar.'
export const ADVERTENCIA_SIN_NADIE = 'Desde ahora anota solo ese teléfono.'

/**
 * La advertencia de la hoja. Sin anotador fijo el cambio es irreversible (la RPC no vuelve a «cada jugador anota su
 * fila»): se destaca (`irreversible`) y dice lo que sí se puede, pasarle la tarjeta a otro. Nunca «no se puede deshacer»
 * junto a «puedes pasarla»: el organizador lo leía como contradicción (simulación LB 9-dic).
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
  /** No juega en la salida (elegida con el buscador, o quien la anota hoy sin jugar en ella). */
  noJuega?: boolean
}

/**
 * A quiénes se les puede pasar la tarjeta: primero el organizador («Tomar la tarjeta»), después los jugadores con cuenta
 * de la salida, los del grupo primero (`cuentasDeLaSalida`; sin repetir al organizador si juega). Al final, quien la
 * anota hoy sin jugar y la cuenta elegida con el buscador (`otro`, «Otro usuario de Golfers+…»). Sin sesión, nadie.
 */
export function opcionesDeAnotador(
  tarjeta: Pick<TarjetaDeGrupo, 'cuentasDeLaSalida' | 'anotador'>,
  userId: string | null,
  otro?: { id: string; name: string } | null,
): OpcionDeAnotador[] {
  if (!userId) return []
  const vigente = tarjeta.anotador?.userId ?? null
  const opciones: OpcionDeAnotador[] = [
    { userId, nombre: 'Yo', grupo: null, esYo: true, anotaAhora: vigente === userId },
    ...tarjeta.cuentasDeLaSalida
      .filter((c) => c.userId !== userId)
      .map((c) => ({ userId: c.userId, nombre: c.nombre, grupo: c.grupo, esYo: false, anotaAhora: vigente === c.userId })),
  ]
  const fuera = (id: string, nombre: string) => {
    if (opciones.some((o) => o.userId === id)) return
    opciones.push({ userId: id, nombre, grupo: null, esYo: false, anotaAhora: vigente === id, noJuega: true })
  }
  if (vigente) fuera(vigente, tarjeta.anotador?.nombre ?? 'Otra persona')
  if (otro) fuera(otro.id, otro.name)
  return opciones
}

export type EnvioCambioDeAnotador =
  | { estado: 'listo' }
  | { estado: 'enviando' }
  /**
   * `mensaje` va dentro de la hoja (sin franjas). `pedido`: sin respuesta, el anotador que se pidió (el cambio pudo
   * haber entrado igual); si la recarga lo trae como anotador, es un éxito. `esperado`: el anotador que se veía al
   * pedirlo (si la recarga trae a otra persona, el aviso ya no corresponde).
   */
  | { estado: 'aviso'; mensaje: string; pedido?: string; esperado?: string | null }
  /** La tarjeta pasó a `nombre` (no al organizador): la hoja ofrece mandarle el link por WhatsApp. */
  | { estado: 'hecho'; nombre: string; whatsapp: string | null }

export interface UseCambiarAnotadorArgs {
  /** Las tarjetas que el panel muestra (la hoja lee siempre la versión vigente de la suya). */
  tarjetas: TarjetaDeGrupo[]
  /** El organizador (el que «Toma la tarjeta»): si la toma él, la hoja se cierra sin ofrecer WhatsApp. */
  userId: string | null
  /** La tarjeta cambió de anotador: el panel la actualiza sin recargar (`nombre`: el de una cuenta que no juega). */
  onCambiado: (grupoId: string, anotadorUserId: string, nombre?: string | null) => void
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
  /** La cuenta encontrada con el buscador («Otro usuario de Golfers+…»): queda como opción y elegida. */
  otro: { id: string; name: string } | null
  elegirOtro: (perfil: { id: string; name: string }) => void
  /** Por qué una cuenta encontrada no puede anotar esta tarjeta (null = puede): `motivoParaNoAnotarLaTarjeta`. */
  motivoParaNoElegir: (perfil: { id: string; name: string | null }) => string | null
  confirmar: () => Promise<void>
}

export function useCambiarAnotador({ tarjetas, userId, onCambiado, onDesactualizado }: UseCambiarAnotadorArgs): UseCambiarAnotadorReturn {
  const [grupoId, setGrupoId] = useState<string | null>(null)
  const [elegido, setElegido] = useState<string | null>(null)
  const [envio, setEnvio] = useState<EnvioCambioDeAnotador>({ estado: 'listo' })
  // La cuenta elegida con el buscador en la hoja abierta (no juega en la salida: el panel no tiene su nombre).
  const [otro, setOtro] = useState<{ id: string; name: string } | null>(null)
  // El nombre de cada cuenta elegida con el buscador: sobrevive a cerrar la hoja (un «Sin señal» que después entró).
  const nombresDeOtros = useRef(new Map<string, string>())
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

  // El cambio entró tras un toque del organizador (la RPC dijo ok, o reintentó y la tarjeta ya traía lo pedido): si la
  // tomó él se cierra la hoja; si se la pasó a otro, la hoja confirma y ofrece mandarle el link.
  const terminar = useCallback((t: TarjetaDeGrupo, anotadorUserId: string) => {
    if (sinSenal.current?.grupoId === t.grupoId) sinSenal.current = null
    setElegido(null)
    setOtro(null)
    if (anotadorUserId === userId) {
      abierto.current = null
      setGrupoId(null)
      setEnvio({ estado: 'listo' })
      return
    }
    setEnvio(envioHecho(t, anotadorUserId, nombresDeOtros.current.get(anotadorUserId)))
  }, [userId])

  // Con la hoja abierta en «Sin señal», la recarga decide el aviso (se compara con lo pedido, guardado en el envío, no
  // con la elección de la hoja, que reabrir borra). Llega sin toque del organizador: nunca cierra la hoja (el siguiente
  // toque caería en el panel de abajo).
  const vigente = tarjeta?.anotador?.userId ?? null
  const pedidoDelAviso = envio.estado === 'aviso' && envio.pedido ? envio.pedido : null
  const esperadoDelAviso = envio.estado === 'aviso' ? envio.esperado ?? null : null
  const sinSenalAhora = tarjeta && pedidoDelAviso ? estadoDelSinSenal({ pedido: pedidoDelAviso, esperado: esperadoDelAviso }, vigente) : null
  const pedidoQueEntro = sinSenalAhora === 'entro' ? pedidoDelAviso : null
  useEffect(() => {
    if (!tarjeta || !pedidoDelAviso || !sinSenalAhora || sinSenalAhora === 'vigente') return
    if (sinSenal.current?.grupoId === tarjeta.grupoId) sinSenal.current = null
    setElegido(null)
    // Entró: «Anotas tú» o la confirmación con WhatsApp. Anota otra persona: reintentar le quitaría la tarjeta sin saberlo.
    setEnvio(sinSenalAhora === 'entro'
      ? envioTrasEntrar(tarjeta, pedidoDelAviso, userId, nombresDeOtros.current.get(pedidoDelAviso))
      : { estado: 'aviso', mensaje: MENSAJE_OTRO_CAMBIO })
  }, [tarjeta, pedidoDelAviso, sinSenalAhora, userId])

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
      const estado = estadoDelSinSenal(pendiente, t.anotador?.userId ?? null)
      if (estado === 'entro') {
        // El cambio sin respuesta sí entró: «Anotas tú» o la confirmación con el link de WhatsApp.
        sinSenal.current = null
        setElegido(null)
        setOtro(null)
        setEnvio(envioTrasEntrar(t, pendiente.pedido, userId, nombresDeOtros.current.get(pendiente.pedido)))
        return
      }
      // Ya anota otra persona (otro cambio llegó después, con la hoja cerrada): el «Sin señal» guardado no corresponde,
      // pero se avisa igual que con la hoja abierta. Si no, el organizador reintenta creyendo que su cambio sigue
      // pendiente y le quita la tarjeta a quien anota ahora sin saberlo.
      if (estado === 'obsoleto') {
        sinSenal.current = null
        setElegido(null)
        setEnvio({ estado: 'aviso', mensaje: MENSAJE_OTRO_CAMBIO })
        return
      }
    }
    setElegido(pendiente ? pendiente.pedido : null)
    // Lo pedido sin respuesta era una cuenta del buscador: vuelve como opción (reintentar es un toque).
    const nombrePendiente = pendiente ? nombresDeOtros.current.get(pendiente.pedido) : undefined
    setOtro(pendiente && nombrePendiente ? { id: pendiente.pedido, name: nombrePendiente } : null)
    setEnvio(viaja ? { estado: 'enviando' }
      : pendiente ? { estado: 'aviso', mensaje: pendiente.mensaje, pedido: pendiente.pedido, esperado: pendiente.esperado }
        : { estado: 'listo' })
  }, [userId])

  const cerrar = useCallback(() => {
    // Se cierra tras un aviso: lo que el panel muestra puede estar viejo.
    if (envio.estado === 'aviso') onDesactualizado()
    abierto.current = null
    setGrupoId(null)
    setElegido(null)
    setOtro(null)
    setEnvio({ estado: 'listo' })
  }, [envio.estado, onDesactualizado])

  const elegir = useCallback((userId: string) => {
    setElegido(userId)
    setEnvio((e) => (e.estado === 'enviando' ? e : { estado: 'listo' }))
  }, [])

  const elegirOtro = useCallback((perfil: { id: string; name: string }) => {
    nombresDeOtros.current.set(perfil.id, perfil.name)
    setOtro(perfil)
    elegir(perfil.id)
  }, [elegir])

  const motivoParaNoElegir = useCallback(
    (perfil: { id: string; name: string | null }) => (tarjeta ? motivoParaNoAnotarLaTarjeta(tarjeta, tarjetas, perfil, userId) : null),
    [tarjeta, tarjetas, userId],
  )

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
    // Tras «Sin señal» ya anota otra persona (el toque llegó antes que el efecto): no se le quita la tarjeta a ciegas.
    if (sinSenalAhora === 'obsoleto') {
      if (sinSenal.current?.grupoId === tarjeta.grupoId) sinSenal.current = null
      setElegido(null)
      setEnvio({ estado: 'aviso', mensaje: MENSAJE_OTRO_CAMBIO })
      return
    }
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
        onCambiado(grupo, r.anotador, nombresDeOtros.current.get(r.anotador) ?? null)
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
      setEnvio(sinRespuesta ? { estado: 'aviso', mensaje, pedido, esperado: vigente } : { estado: 'aviso', mensaje })
    } finally {
      enVuelo.current = null
      // La hoja de otro grupo que pidió esperar ya puede confirmar.
      if (!esLaHoja()) setEnvio((e) => (e.estado === 'aviso' && e.mensaje === mensajeEsperaOtroGrupo(tarjeta.nombre) ? { estado: 'listo' } : e))
    }
  }, [tarjeta, elegido, vigente, pedidoQueEntro, sinSenalAhora, onCambiado, onDesactualizado, terminar, releerMasTarde])

  return { tarjeta, elegido, envio, abrir, cerrar, elegir, otro, elegirOtro, motivoParaNoElegir, confirmar }
}
