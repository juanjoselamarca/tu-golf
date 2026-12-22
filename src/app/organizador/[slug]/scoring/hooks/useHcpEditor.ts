// Edición inline del handicap de inscripción: en la tabla de jugadores del panel (antes de iniciar y en juego)
// y en Scoring → Resumen. La celda es `CeldaHandicapInscrito`.
// Persistencia vía la ruta del servidor (`updatePlayerHandicap`), que con el torneo
// iniciado lleva la corrección a la tarjeta del grupo y al hándicap del equipo.
// El caller decide qué refrescar al guardar (roster local + board del Resumen, que
// reparte golpes con este número) y qué recargar si otro cambio llegó primero.

import { useCallback, useMemo, useRef, useState } from 'react'
import { useToast } from '@/hooks/useToast'
import { captureError } from '@/lib/error-tracking'
import {
  HandicapCambiadoError,
  HandicapNoGuardadoError,
  updatePlayerHandicap,
} from '@/lib/data/tournaments/scoring'
import {
  courseDataDeInscripcion,
  esHandicapDeInscripcionValido,
  MENSAJE_HANDICAP_NO_ES_NUMERO,
  MENSAJE_HANDICAP_UN_DECIMAL,
  mensajeHandicapFueraDeRango,
  parsearHandicap,
  presentacionHandicapInscrito,
  rangoDeHandicapDeInscripcion,
  sinMarcaDeVacio,
  textoCampoHandicap,
  tieneUnDecimalComoMaximo,
} from '@/golf/handicap-index-range'

/**
 * Editar por el HCP (torneo WHS, «escribes uno, sale el otro»): el comité escribe el HCP de 18 hoyos y se guarda el
 * índice que lo da con su tee (`indiceDesdeHcpVisibleDelInscrito`). Mismo guardado, misma ruta, misma validación.
 */
export interface EdicionPorHcp {
  /** El HCP que se ve hoy (null si no hay): escribir el mismo conserva el índice inscrito, no lo mueve al centro. */
  actual: number | null
  /** HCP entero → índice que lo da; null si ninguno. */
  aIndice: (hcp: number) => number | null
}

/** Qué casilla de la fila se edita: la del índice inscrito (o el HCP en raw) o la del HCP derivado. */
export type CampoEditado = 'inscrito' | 'hcp'

/**
 * Una casilla abierta. La identidad es (jugador, casilla): una fila tiene DOS (índice y HCP), así que el jugador solo
 * no alcanza. Todo lo que el guardado necesita vive en la sesión y no en estado compartido: abrir otra casilla no
 * puede cambiarle la conversión, el esperado ni el texto a la que se está guardando.
 */
interface Sesion {
  playerId: string
  campo: CampoEditado
  /** La conversión del HCP abierto; null = se edita lo inscrito tal cual. */
  porHcp: EdicionPorHcp | null
  /** Lo que el organizador VIO al abrir el editor: la ruta lo exige para no pisar otro cambio. */
  esperado: number | null
  /** El texto con que se abrió: salir (blur) sin cambiarlo no guarda ni avisa. */
  textoInicial: string
  /** Lo escrito hasta ahora. */
  texto: string
}

const esLaSesion = (s: Sesion, playerId: string, campo?: CampoEditado): boolean =>
  s.playerId === playerId && (campo == null || s.campo === campo)

interface UseHcpEditorArgs {
  slug: string
  onSaved: (playerId: string, value: number) => void
  /** `tournaments.hcp_calc_mode`: en WHS la columna guarda el ÍNDICE; en raw, el course handicap. */
  hcpCalcMode: string | null | undefined
  /** Cancha de la ronda 1: en raw el rango creíble sale de SU fórmula. */
  course: Parameters<typeof courseDataDeInscripcion>[0]
  /** Otro cambio del mismo hándicap llegó primero (409): recargar lo que muestra el panel. */
  onConflicto: () => void
}

export function useHcpEditor({ slug, onSaved, hcpCalcMode, course, onConflicto }: UseHcpEditorArgs) {
  const { showError, showSuccess, showWarning } = useToast()
  // La sesión viva (ref: la leen los handlers de un render anterior, como el blur que llega al desmontar) y lo que se
  // pinta (estado). Enter con el mismo número SÍ guarda: es el reintento que re-propaga a tarjeta, equipo y tabla de SI.
  const sesionRef = useRef<Sesion | null>(null)
  const [abierta, setAbierta] = useState<{ playerId: string; campo: CampoEditado } | null>(null)
  const [editValue, setEditValueState] = useState('')
  const setEditValue = useCallback((texto: string) => {
    if (sesionRef.current) sesionRef.current.texto = texto
    setEditValueState(texto)
  }, [])
  // Blur y Enter llaman los dos a `save`: el segundo, con el mismo esperado, sería un 409 falso.
  // El ref corta la reentrada en el mismo tick; `guardando` deshabilita el input y lo muestra.
  // Ambos son POR JUGADOR: mientras se guarda A (blur) el organizador ya puede estar editando B.
  const enVuelo = useRef(new Set<string>())
  const [guardando, setGuardando] = useState<ReadonlySet<string>>(() => new Set())

  // Rango desde la fuente única `@/golf/handicap-index-range`: índice (−10..54)
  // en WHS; en raw, también la imagen de ese rango por la fórmula de la cancha,
  // porque ahí la columna guarda un course handicap que pasa de 54 legítimamente.
  const rango = useMemo(
    () => rangoDeHandicapDeInscripcion(hcpCalcMode, courseDataDeInscripcion(course)),
    [hcpCalcMode, course],
  )

  // Rótulo y formato del panel (Índice en WHS, HCP en el resto): el editor habla igual que la columna.
  const { rotulo, enFrase, formatear } = useMemo(() => presentacionHandicapInscrito(hcpCalcMode), [hcpCalcMode])

  const cancel = useCallback(() => {
    sesionRef.current = null
    setAbierta(null)
  }, [])
  /** Cierra ESA sesión; si el organizador ya abrió otra casilla, esa queda abierta. */
  const cerrar = useCallback((sesion: Sesion) => {
    if (sesionRef.current !== sesion) return
    sesionRef.current = null
    setAbierta(null)
  }, [])

  // Guardados cuya tarjeta quedó pendiente: al tocar el número y salir se reintenta aunque el texto no cambie.
  const pendientes = useRef(new Set<string>())

  /** Guarda la casilla abierta de ese jugador (`campo`: la que dice el que llama; sin él, la que esté abierta). */
  const save = useCallback(
    async (playerId: string, campo?: CampoEditado) => {
      const sesion = sesionRef.current
      if (!sesion || !esLaSesion(sesion, playerId, campo)) return
      if (enVuelo.current.has(playerId)) return
      const { porHcp, esperado } = sesion
      const cerrarSi = () => cerrar(sesion)
      // "+2" (notación del golf) y "-2" (como lo guarda la app) son el mismo plus.
      // Coma o punto. Lo que no es número (también «--2» o «2 5») da NaN.
      const escrito = parsearHandicap(sesion.texto)
      // Lo que no es número no es un problema de rango: decirle cómo se escribe, no «entre +10 y 54».
      if (Number.isNaN(escrito)) {
        showWarning(`${porHcp ? 'HCP' : rotulo} inválido`, MENSAJE_HANDICAP_NO_ES_NUMERO)
        cerrarSi()
        return
      }
      let value = escrito
      if (porHcp) {
        // El HCP es entero: con decimales o sin índice que lo dé con su tee, no se adivina.
        const indice = !Number.isInteger(escrito) ? null
          : escrito === porHcp.actual && esperado != null ? esperado
          : porHcp.aIndice(escrito)
        if (indice == null) {
          showWarning('HCP inválido', Number.isInteger(escrito) ? 'Con su tee, ningún índice da ese HCP.' : 'Escribe un HCP entero (14, o +2 si es plus).')
          cerrarSi()
          return
        }
        value = indice
      }
      if (!esHandicapDeInscripcionValido(value, rango)) {
        showWarning(`${rotulo} inválido`, mensajeHandicapFueraDeRango(rango))
        cerrarSi()
        return
      }
      // La columna es numeric(4,1): "12.45" se guardaría 12.5 y la tarjeta quedaría con otro número.
      if (!tieneUnDecimalComoMaximo(value)) {
        showWarning(`${rotulo} inválido`, MENSAJE_HANDICAP_UN_DECIMAL)
        cerrarSi()
        return
      }
      enVuelo.current.add(playerId)
      setGuardando((s) => new Set(s).add(playerId))
      try {
        // El que quedó en la base (lo devuelve la ruta), no el tipeado.
        let { value: guardado, tarjetaPendiente } = await updatePlayerHandicap(slug, playerId, value, esperado, rango)
        // El número quedó, la tabla de SI de su match no: re-guardar el mismo la vuelve a fijar. Un reintento automático.
        if (tarjetaPendiente) {
          tarjetaPendiente = await updatePlayerHandicap(slug, playerId, guardado, guardado, rango)
            .then((r) => r.tarjetaPendiente)
            .catch(() => true)
        }
        onSaved(playerId, guardado)
        // Si ya se abrió la OTRA casilla de este jugador, nació con el esperado de antes de este guardado: se pone al
        // día, o su envío sería un 409 falso («Otro cambio llegó primero») que bota lo escrito.
        const abiertaAhora = sesionRef.current
        if (abiertaAhora && abiertaAhora.playerId === playerId && abiertaAhora.esperado === esperado) abiertaAhora.esperado = guardado
        if (tarjetaPendiente) {
          pendientes.current.add(playerId)
          showWarning(`${rotulo} guardado, falta su tarjeta`, 'No se alcanzó a ajustar su match. Revisa la señal, toca el número y confirma para reintentar.')
        } else {
          pendientes.current.delete(playerId)
          showSuccess(`${porHcp ? 'HCP' : rotulo} actualizado`, '', { duration: 1500 })
        }
      } catch (e) {
        if (e instanceof HandicapCambiadoError) {
          showWarning('Otro cambio llegó primero', 'Recargamos los datos: revisa y vuelve a intentarlo.')
          onConflicto()
        } else if (e instanceof HandicapNoGuardadoError) {
          // El servidor dice por qué (rango, decimales, demasiados cambios seguidos).
          showError('No se guardó', e.message)
        } else {
          void captureError(e, { context: 'scoring.useHcpEditor.save', meta: { playerId } })
          showError('Error', `No se pudo actualizar el ${enFrase}.`)
        }
      } finally {
        enVuelo.current.delete(playerId)
        setGuardando((s) => {
          const n = new Set(s)
          n.delete(playerId)
          return n
        })
        // Cierra SU editor; si el organizador ya abrió otra casilla, esa queda abierta.
        cerrarSi()
      }
    },
    [cerrar, enFrase, onConflicto, onSaved, rango, rotulo, showError, showSuccess, showWarning, slug],
  )

  /**
   * Al perder el foco: sin cambios cierra (salvo que falte su tarjeta, ahí reintenta); con cambios guarda. `campo`: la
   * casilla que perdió el foco. El navegador puede avisarlo al desmontarla, cuando ya se abrió la otra casilla del mismo
   * jugador: sin el campo, ese blur tardío guardaría la casilla nueva.
   */
  const salir = useCallback(
    (playerId: string, campo?: CampoEditado) => {
      const sesion = sesionRef.current
      if (!sesion || !esLaSesion(sesion, playerId, campo)) return
      if (enVuelo.current.has(playerId)) return
      if (sinMarcaDeVacio(sesion.texto).trim() === sesion.textoInicial &&!pendientes.current.has(playerId)) cerrar(sesion)
      else void save(playerId, sesion.campo)
    },
    [cerrar, save],
  )

  /** `porHcp`: se abre la casilla del HCP (torneo WHS); sin él, la del índice inscrito. */
  const startEdit = useCallback((playerId: string, current: number | null, porHcp?: EdicionPorHcp) => {
    const campo: CampoEditado = porHcp ? 'hcp' : 'inscrito'
    // En el iPhone tocar otra casilla puede no avisar que la anterior perdió el foco: se guarda acá. También la otra
    // casilla del MISMO jugador (índice → HCP): sin esto lo escrito en el índice se perdía en silencio.
    const previa = sesionRef.current
    if (previa && !esLaSesion(previa, playerId, campo)) salir(previa.playerId, previa.campo)
    // Se precarga exactamente como se muestra ("+2.0"), no como lo guarda la base ("-2").
    const texto = porHcp ? textoCampoHandicap(porHcp.actual) : current == null ? '' : formatear(current)
    sesionRef.current = { playerId, campo, porHcp: porHcp ?? null, esperado: current, textoInicial: texto, texto }
    setAbierta({ playerId, campo })
    setEditValueState(texto)
  }, [formatear, salir])

  const editingId = abierta?.playerId ?? null
  const campo: CampoEditado = abierta?.campo ?? 'inscrito'
  return { editingId, campo, editValue, setEditValue, startEdit, cancel, save, salir, guardando }
}

export type UseHcpEditorReturn = ReturnType<typeof useHcpEditor>
