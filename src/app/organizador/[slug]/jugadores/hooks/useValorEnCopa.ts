'use client'

// Puntaje personalizado de la copa (decisión 01-dic-2026): el organizador le da a cada match un valor de 1, 2 o 3 y
// la marca «Capitanes». El interruptor está prendido si algún match ya es personalizado (`copaConPuntajePersonalizado`)
// o si el organizador lo acaba de prender; apagarlo vuelve todo a 1 sin marca (con confirmación si algo cambia). Los
// valores quedan fijos cuando algún match tiene un hoyo anotado (`bloqueado`, lo exige también el servidor).

import { useCallback, useEffect, useRef, useState } from 'react'
import { captureError } from '@/lib/error-tracking'
import {
  copaConPuntajePersonalizado, puntosEnJuegoDeLaCopa, VALOR_DE_MATCH_POR_DEFECTO, type ValorDeMatch,
} from '@/golf/formats/copa-match-play'
import type { MatchConValor } from '@/lib/data/tournaments/valor-en-copa'
import type { ConfirmModalProps } from '@/components/ConfirmModal'

interface Respuesta { matches: MatchConValor[]; disponible: boolean; bloqueado: boolean }

const ERROR_AL_LEER = 'No se pudo leer el puntaje de la copa. Recarga la página.'
const ERROR_AL_GUARDAR = 'No se pudo guardar el puntaje. Intenta de nuevo.'

export interface ValorEnCopa {
  cargando: boolean
  matches: MatchConValor[]
  /** La migración está aplicada (si no, todo vale 1 y no se puede cambiar). */
  disponible: boolean
  /** Algún match ya tiene un hoyo anotado: los valores quedan fijos. */
  bloqueado: boolean
  encendido: boolean
  /** Hay un cambio en camino: los controles esperan. */
  guardando: boolean
  error: string | null
  puntosEnJuego: number
  /** Vuelve a pedir los matches (tras un error al leer). */
  reintentar: () => void
  alternar: () => void
  cambiarValor: (grupoId: string, valor: ValorDeMatch) => void
  alternarCapitanes: (grupoId: string) => void
  confirmModalProps: ConfirmModalProps
}

/** `clave`: cambia cuando se crean o borran grupos (la lista de matches se relee). */
export function useValorEnCopa(slug: string, clave: string): ValorEnCopa {
  const [datos, setDatos] = useState<Respuesta | null>(null)
  const [abierto, setAbierto] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmando, setConfirmando] = useState(false)
  const url = `/api/torneos/${encodeURIComponent(slug)}/valor-en-copa`
  const vigente = useRef(0)

  const leer = useCallback(async () => {
    const pedido = ++vigente.current
    try {
      const res = await fetch(url, { cache: 'no-store' })
      if (!res.ok) throw new Error(`valor-en-copa GET ${res.status}`)
      const json = (await res.json()) as Respuesta
      if (pedido === vigente.current) { setDatos(json); setError(null) }
    } catch (err) {
      void captureError(err, { context: 'organizador.valor-en-copa.leer', meta: { slug } })
      if (pedido === vigente.current) setError(ERROR_AL_LEER)
    }
  }, [url, slug])

  useEffect(() => { void leer() }, [leer, clave])

  const matches = datos?.matches ?? []
  const personalizado = copaConPuntajePersonalizado(matches)
  const encendido = personalizado || abierto
  const puntosEnJuego = puntosEnJuegoDeLaCopa(matches)

  const escribir = useCallback(async (cuerpo: object, optimista: MatchConValor[] | null) => {
    setGuardando(true)
    setError(null)
    const antes = datos
    if (optimista && datos) setDatos({ ...datos, matches: optimista })
    try {
      const res = await fetch(url, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) })
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string }
        if (antes) setDatos(antes)
        // 409 = otro dispositivo anotó el primer hoyo: se relee y la sección muestra el bloqueo (sin repetirlo como error).
        if (res.status !== 409) setError(json.error ?? ERROR_AL_GUARDAR)
        if (res.status === 409 || res.status === 404) void leer()
        return false
      }
      void leer()
      return true
    } catch (err) {
      void captureError(err, { context: 'organizador.valor-en-copa.guardar', meta: { slug } })
      if (antes) setDatos(antes)
      setError(ERROR_AL_GUARDAR)
      return false
    } finally {
      setGuardando(false)
    }
  }, [datos, url, slug, leer])

  const editable = !!datos && datos.disponible && !datos.bloqueado && !guardando

  const cambiar = (grupoId: string, cambio: (m: MatchConValor) => MatchConValor) => {
    const m = matches.find((x) => x.id === grupoId)
    if (!m || !editable) return
    const nuevo = cambio(m)
    if (nuevo.valor === m.valor && nuevo.capitanes === m.capitanes) return
    void escribir({ grupoId, valor: nuevo.valor, capitanes: nuevo.capitanes }, matches.map((x) => (x.id === grupoId ? nuevo : x)))
  }

  const restablecer = async () => {
    setConfirmando(false)
    if (await escribir({ restablecer: true }, matches.map((m) => ({ ...m, valor: VALOR_DE_MATCH_POR_DEFECTO, capitanes: false })))) setAbierto(false)
  }

  const alternar = () => {
    if (!editable) return
    if (!encendido) { setAbierto(true); return }
    // Apagar con todo a 1 y sin marca no cambia nada: se apaga sin preguntar.
    if (!personalizado) { setAbierto(false); return }
    setConfirmando(true)
  }

  return {
    cargando: datos == null && error == null,
    matches,
    disponible: datos?.disponible ?? false,
    bloqueado: datos?.bloqueado ?? false,
    encendido,
    guardando,
    error,
    puntosEnJuego,
    reintentar: () => { void leer() },
    alternar,
    cambiarValor: (grupoId, valor) => cambiar(grupoId, (m) => ({ ...m, valor })),
    alternarCapitanes: (grupoId) => cambiar(grupoId, (m) => ({ ...m, capitanes: !m.capitanes })),
    confirmModalProps: {
      isOpen: confirmando,
      onConfirm: () => { void restablecer() },
      onCancel: () => setConfirmando(false),
      title: '¿Volver al puntaje normal?',
      description: 'Todos los matches vuelven a valer 1 punto y se quita la marca Capitanes.',
      confirmText: 'Volver a 1 punto',
      cancelText: 'Cancelar',
      variant: 'warning',
    },
  }
}
