// hooks/useHandicapDeParejas.ts
//
// Hándicap de pareja en el panel (LB Open): el calculado (35/15) y el que fija el comité, por grupo de scramble o
// foursome. Antes de iniciar se lee y se escribe por `/api/torneos/[slug]/parejas/handicap` (el servidor calcula con
// las mismas funciones que el inicio). `firma` cambia cuando cambia algo que mueve el calculado (integrantes, índices,
// tees): entonces se relee.

import { useCallback, useEffect, useRef, useState } from 'react'
import { captureError } from '@/lib/error-tracking'
import { fetchJsonConPlazo, JsonInvalidoError } from '@/lib/red/fetch-json-con-plazo'

export interface HandicapDePareja {
  calculado: number | null
  comite: number | null
  /** Escala de los dos números: 18, o 9 en una copa de 9 hoyos del LB Open (los 9 que se juegan). */
  hoyos: 9 | 18
  /** Salida del nueve que se juega (1 o 10) en la escala de 9; null a 18. */
  hoyoInicio: 1 | 10 | null
}

const SIN_PAREJAS: ReadonlyMap<string, HandicapDePareja> = new Map()

/** Con señal mala en cancha no se espera minutos: pasado este plazo la lectura cae al aviso con «Reintentar». */
export const PLAZO_HANDICAP_PAREJAS_MS = 15_000

const urlDe = (slug: string) => `/api/torneos/${encodeURIComponent(slug)}/parejas/handicap`

/** Lee el HCP de las parejas. Plazo sobre fetch y cuerpo, sin AbortSignal.timeout (no existe en iOS 15). */
async function leerParejas(slug: string, enVuelo: { current: number }): Promise<Map<string, HandicapDePareja>> {
  enVuelo.current += 1
  try {
    return await leerParejasSinContar(slug)
  } finally {
    enVuelo.current -= 1
  }
}

async function leerParejasSinContar(slug: string): Promise<Map<string, HandicapDePareja>> {
  const { res, json } = await fetchJsonConPlazo(urlDe(slug), { cache: 'no-store' }, PLAZO_HANDICAP_PAREJAS_MS)
  if (!res.ok) throw new Error(`GET parejas/handicap ${res.status}`)
  const body = (json ?? {}) as { parejas?: Array<HandicapDePareja & { grupoId: string }> }
  return new Map((body.parejas ?? []).map((p) => [p.grupoId, { calculado: p.calculado, comite: p.comite, hoyos: p.hoyos === 9 ? 9 : 18, hoyoInicio: p.hoyoInicio === 10 ? 10 : p.hoyoInicio === 1 ? 1 : null }]))
}

export type GuardarHandicap = (grupoId: string, valor: number | null) => Promise<string | null>

/** Lo que se guarda: el número del comité, o null si es el calculado (escribir el calculado = volver a él). */
export function valorAGuardar(valor: number | null, calculado: number | null): number | null {
  return valor !== null && valor === calculado ? null : valor
}

/**
 * Firma de relectura (no se muestra): cambia cuando cambia algo que mueve el calculado. Integrantes de cada grupo y,
 * por inscrito, lo que entra a su huella (`huellaDe` en colocarInscrito.ts: estado, índice, tee, género y categoría)
 * más el índice del perfil (lo usa quien no tiene índice inscrito). Una sola lista: los inscritos del panel ya traen
 * su tee y su género.
 */
export function firmaDeParejas(
  grupos: ReadonlyArray<{ id: string; players: ReadonlyArray<{ player_id: string }> }>,
  inscritos: ReadonlyArray<{
    id: string
    status: string
    handicap_at_registration: number | null
    category_id?: string | null
    tee_id?: string | null
    genero?: string | null
    profiles: { indice: number | null } | null
  }>,
): string {
  return JSON.stringify([
    grupos.map((g) => [g.id, g.players.map((p) => p.player_id)]),
    inscritos.map((p) => [
      p.id, p.status, p.handicap_at_registration, p.category_id ?? null, p.profiles?.indice ?? null, p.tee_id ?? null, p.genero ?? null,
    ]),
  ])
}

export function useHandicapDeParejas({
  slug,
  activo,
  firma,
  onGuardado,
}: {
  slug: string
  /** Bola compartida y torneo sin empezar: si no, no hay nada que leer ni escribir. */
  activo: boolean
  firma: string
  /** Tras guardar (el motivo para no iniciar lee `handicap_comite` de los grupos). */
  onGuardado: () => void
}) {
  const [parejas, setParejas] = useState<Map<string, HandicapDePareja>>(new Map())
  const [version, setVersion] = useState(0)
  const [errorLectura, setErrorLectura] = useState(false)
  // «Reintentar» tocado y la relectura aún no vuelve: el botón lo dice (sin señal, un aviso idéntico parece muerto).
  const [reintentando, setReintentando] = useState(false)
  // Orden de las lecturas (efecto y verificación de un guardado): solo la última que salió escribe el mapa, para que
  // una lectura lenta no pise con calculados viejos a otra más nueva.
  const lecturaSeq = useRef(0)
  // Lecturas en vuelo: un guardado que responde 200 las deja viejas (salieron antes de que quedara grabado).
  const lecturasEnVuelo = useRef(0)

  useEffect(() => {
    if (!activo) return
    let vigente = true
    void (async () => {
      // La secuencia decide solo quién escribe el mapa; las banderas se resuelven siempre (si no, «Reintentando…»
      // podría quedar pegado cuando una verificación más nueva gana la secuencia).
      const mia = ++lecturaSeq.current
      try {
        const leidas = await leerParejas(slug, lecturasEnVuelo)
        if (!vigente) return
        if (mia === lecturaSeq.current) setParejas(leidas)
        setErrorLectura(false)
        setReintentando(false)
      } catch (err) {
        void captureError(err, { context: 'useHandicapDeParejas.leer', meta: { slug } })
        if (vigente) {
          setReintentando(false)
          // Si una verificación más nueva ya trajo datos, esta lectura vieja no bloquea las tarjetas.
          if (mia === lecturaSeq.current) setErrorLectura(true)
        }
      }
    })()
    return () => {
      vigente = false
    }
  }, [activo, slug, firma, version])

  /** Devuelve el error para mostrar, o null si quedó guardado. */
  const guardar: GuardarHandicap = useCallback(
    async (grupoId, valor) => {
      const actual = parejas.get(grupoId)
      const nuevo = valorAGuardar(valor, actual?.calculado ?? null)
      const esperado = actual?.comite ?? null
      if (nuevo === esperado) return null
      /**
       * Sin respuesta clara (corte, cuerpo raro, 409): se relee al tiro. Si en el servidor ya está el número pedido,
       * quedó guardado (el corte fue a la vuelta, o el 409 es por el propio guardado anterior): éxito, sin aviso. Si
       * no, se muestra lo que quedó y el motivo.
       */
      const verificar = async (motivo: string): Promise<string | null> => {
        try {
          const mia = ++lecturaSeq.current
          const leidas = await leerParejas(slug, lecturasEnVuelo)
          if (mia === lecturaSeq.current) {
            setParejas(leidas)
            setErrorLectura(false)
          }
          if (leidas.has(grupoId) && (leidas.get(grupoId)?.comite ?? null) === nuevo) {
            onGuardado()
            return null
          }
        } catch {
          // La relectura tampoco pasó: queda el aviso de la tarjeta y el campo con lo último conocido.
          setVersion((v) => v + 1)
        }
        return motivo
      }
      try {
        const { res, json } = await fetchJsonConPlazo(
          urlDe(slug),
          { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ grupoId, valor: nuevo, esperado }) },
          PLAZO_HANDICAP_PAREJAS_MS,
          { leerCuerpoSiNoOk: true },
        )
        const body = (json ?? {}) as { comite?: number | null; error?: string }
        if (!res.ok) {
          const motivo = body.error ?? 'No se pudo guardar el hándicap. Intenta de nuevo.'
          // Solo un 409 o un 5xx pueden esconder un guardado que sí quedó; el resto (400, 401, 429) es claro.
          if (res.status === 409 || res.status >= 500) return await verificar(motivo)
          setVersion((v) => v + 1)
          return motivo
        }
        if (lecturasEnVuelo.current > 0) {
          // Una lectura que salió antes del guardado volvería con el número viejo: se descarta y se relee después.
          lecturaSeq.current += 1
          setVersion((v) => v + 1)
        }
        // El calculado, del mapa actual: una relectura que llegó durante el guardado ya pudo traer uno nuevo.
        setParejas((prev) => new Map(prev).set(grupoId, { calculado: prev.get(grupoId)?.calculado ?? null, comite: body.comite ?? null, hoyos: prev.get(grupoId)?.hoyos ?? 18, hoyoInicio: prev.get(grupoId)?.hoyoInicio ?? null }))
        onGuardado()
        return null
      } catch (err) {
        void captureError(err, { context: 'useHandicapDeParejas.guardar', meta: { slug, grupoId } })
        // Un cuerpo que no es JSON (502 en HTML) no es culpa de la señal del organizador.
        return await verificar(
          err instanceof JsonInvalidoError
            ? 'No se pudo guardar el hándicap. Intenta de nuevo.'
            : 'Sin conexión. Revisa la señal y vuelve a intentar.',
        )
      }
    },
    [parejas, slug, onGuardado],
  )

  // Torneo ya iniciado o formato sin hándicap de pareja: nada que mostrar (lo leído antes no vale).
  const releer = useCallback(() => {
    setReintentando(true)
    setVersion((v) => v + 1)
  }, [])
  return {
    parejas: activo ? parejas : SIN_PAREJAS,
    guardar,
    errorLectura: activo && errorLectura,
    reintentando: activo && reintentando,
    releer,
  }
}
