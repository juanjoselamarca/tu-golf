/**
 * Lado de la página del «abrir el scorer sin señal» (LB Open 10-dic-2026). El service worker
 * (`public/sw-sin-senal.js`) guarda la página del scorer y sus archivos para que, si el navegador descarta la pestaña y
 * el anotador la reabre donde no hay señal, el scorer abra igual (los datos salen de la copia local de la ronda).
 *
 * Llegar al scorer navegando dentro de la app no le pide el HTML al service worker (Next trae solo los datos), y la
 * primera visita ocurre antes de que el service worker controle la página: por eso la página le AVISA qué scorer abrió
 * y qué archivos cargó. El mensaje es el contrato con el SW (mismo `type` que `MENSAJE_GUARDAR` allá).
 */
export const MENSAJE_GUARDAR_PARA_SIN_SENAL = 'GUARDAR_PARA_SIN_SENAL'

const PREFIJO_ESTATICOS = '/_next/static/'

export interface PedidoGuardarParaSinSenal {
  url: string
  recursos: string[]
  /** Volver a pedir el HTML y reemplazar la copia (una vez por carga de página; al ocultarse, solo los archivos). */
  pagina: boolean
}

/** Los archivos de `/_next/static/` que esta página cargó (scripts, estilos, fuentes), sin repetir. */
export function recursosEstaticosCargados(doc: Document, perf: Pick<Performance, 'getEntriesByType'> | undefined): string[] {
  const origen = doc.location?.origin ?? ''
  const urls = new Set<string>()
  const sumar = (u: string | null | undefined) => {
    if (!u) return
    try {
      const url = new URL(u, origen)
      if (url.origin === origen && url.pathname.startsWith(PREFIJO_ESTATICOS)) urls.add(url.href)
    } catch { /* URL rara: no es de la app */ }
  }
  // Navegadores (y jsdom) sin Resource Timing: quedan los <script>/<link> del documento.
  if (typeof perf?.getEntriesByType === 'function') for (const e of perf.getEntriesByType('resource')) sumar(e.name)
  doc.querySelectorAll('script[src]').forEach(s => sumar(s.getAttribute('src')))
  doc.querySelectorAll('link[href]').forEach(l => sumar(l.getAttribute('href')))
  return [...urls]
}

/**
 * Le pide al service worker activo que guarde esta página para sin señal. Sin SW (o sin soporte), no hace nada.
 * `url`: otro scorer a guardar con los mismos archivos (la salida de la copa guarda el de cada tarjeta hermana: así el
 * link del Match 4 abre sin señal aunque se haya anotado desde el del Match 3).
 */
export async function guardarParaSinSenal(pagina: boolean, url?: string): Promise<void> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return
  try {
    const reg = await navigator.serviceWorker.ready
    const payload: PedidoGuardarParaSinSenal = {
      url: url ?? location.pathname,
      recursos: recursosEstaticosCargados(document, typeof performance === 'undefined' ? undefined : performance),
      pagina,
    }
    reg.active?.postMessage({ type: MENSAJE_GUARDAR_PARA_SIN_SENAL, payload })
  } catch { /* sin SW: la app funciona igual con señal */ }
}
