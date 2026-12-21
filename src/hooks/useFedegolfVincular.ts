'use client'
import { useState } from 'react'
import { captureError } from '@/lib/error-tracking'
import { useAuth } from '@/contexts/AuthContext'
import { olvidarVinculo } from '@/lib/fedegolf/vinculo-local'
import type { ResultadoVinculoFedegolf } from '@/lib/data/perfil'

/**
 * Vincular / desvincular la cuenta FedeGolf del usuario.
 *
 * Habla SIEMPRE con el backend existente (POST/DELETE /api/fedegolf/vincular),
 * que hace el login real en fedegolf.cl, cifra las credenciales y guarda la fila
 * en fedegolf_credentials. Este hook NO toca Supabase directo — solo el endpoint.
 *
 * El estado de vinculación (`FedegolfStatus`) lo trae el server component y lo
 * mantiene PerfilView; este hook informa los cambios vía onLinked / onUnlinked
 * para que la card del índice y el perfil se actualicen sin recargar.
 */

interface Options {
  /** Se llama al vincular OK con lo que trajo FedeGolf. */
  onLinked: (r: ResultadoVinculoFedegolf) => void
  /** Se llama al desvincular OK. */
  onUnlinked: () => void
}

/** Normaliza el RUT: sin puntos, con guion, cuerpo + dígito verificador en mayúscula. */
export function normalizeRut(raw: string): string {
  const clean = raw.trim().replace(/\./g, '').replace(/\s/g, '').replace(/-/g, '').toUpperCase()
  if (clean.length < 2) return clean
  return `${clean.slice(0, -1)}-${clean.slice(-1)}`
}

/** Tope de espera de las tarjetas tras vincular: pasado esto el vínculo sigue y se cierra igual. */
export const ESPERA_TARJETAS_MS = 25_000

/**
 * Trae las tarjetas oficiales recién vinculada la cuenta, y espera a que queden guardadas.
 * Sin esto, la pantalla que se recarga al vincular decía «Aún no hay tarjetas» (el sync de
 * fondo, `FedegolfSync`, corre una sola vez al abrir la app, antes de vincular). Fail-soft:
 * nunca lanza; un fallo o el tope de espera solo dejan las tarjetas para el próximo sync.
 */
export async function traerTarjetasTrasVincular(
  fetchImpl: typeof fetch = fetch,
  esperaMs: number = ESPERA_TARJETAS_MS,
): Promise<boolean> {
  const corte = new AbortController()
  const t = setTimeout(() => corte.abort(), esperaMs)
  try {
    const res = await fetchImpl('/api/fedegolf/sync-tarjetas', { method: 'POST', signal: corte.signal })
    const body = (await res.json().catch(() => null)) as { ok?: boolean } | null
    return res.ok && body?.ok === true
  } catch {
    return false
  } finally {
    clearTimeout(t)
  }
}

export function useFedegolfVincular({ onLinked, onUnlinked }: Options) {
  const { user } = useAuth()
  const [submitting, setSubmitting] = useState(false)
  /** Ya vinculó; falta traer sus tarjetas (segunda mitad de `submitting`). */
  const [trayendoTarjetas, setTrayendoTarjetas] = useState(false)
  const [unlinking, setUnlinking] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const clearError = () => setError(null)

  const vincular = async (rut: string, password: string): Promise<boolean> => {
    if (submitting) return false
    setError(null)

    const rutNorm = normalizeRut(rut)
    if (!rutNorm || rutNorm.length < 3 || !password.trim()) {
      setError('Ingresa tu RUT y clave de FedeGolf.')
      return false
    }

    setSubmitting(true)
    try {
      const res = await fetch('/api/fedegolf/vincular', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rut: rutNorm, password }),
      })
      const body = (await res.json().catch(() => null)) as
        | { ok?: boolean; indice?: number | null; sin_indice?: boolean; sincronizado?: boolean; error?: string }
        | null

      if (!res.ok || !body?.ok) {
        // El 400 del endpoint significa login rechazado por fedegolf.cl. Mostramos
        // un mensaje limpio en vez del string técnico del backend ("login fallido
        // (status 400)…"). Otros códigos: mostramos el error del server si viene.
        const msg = res.status === 400
          ? 'No pudimos entrar a FedeGolf. Revisa tu RUT y clave, e intenta de nuevo.'
          : (body?.error || 'No se pudo vincular. Intenta de nuevo en un momento.')
        setError(msg)
        return false
      }

      // FedegolfSync deja de saltarse el sync en este dispositivo desde ya.
      if (user) olvidarVinculo(user.id)
      setTrayendoTarjetas(true)
      await traerTarjetasTrasVincular()
      onLinked({ indice: body.indice ?? null, sinIndice: body.sin_indice === true, sincronizado: body.sincronizado === true })
      return true
    } catch (err) {
      captureError(err, { context: 'useFedegolfVincular.vincular' })
      setError('Error de conexión. Intenta de nuevo.')
      return false
    } finally {
      setSubmitting(false)
      setTrayendoTarjetas(false)
    }
  }

  const desvincular = async (): Promise<boolean> => {
    if (unlinking) return false
    setError(null)
    setUnlinking(true)
    try {
      const res = await fetch('/api/fedegolf/vincular', { method: 'DELETE' })
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null
        setError(body?.error || 'No se pudo desvincular. Intenta de nuevo.')
        return false
      }
      onUnlinked()
      return true
    } catch (err) {
      captureError(err, { context: 'useFedegolfVincular.desvincular' })
      setError('Error de conexión. Intenta de nuevo.')
      return false
    } finally {
      setUnlinking(false)
    }
  }

  return { vincular, desvincular, submitting, trayendoTarjetas, unlinking, error, clearError }
}
