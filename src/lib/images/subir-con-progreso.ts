// Sube un formulario con XMLHttpRequest para poder mostrar el progreso (fetch no lo da) y cancelarlo. Lo usa el selector
// de la foto del evento: en cancha, con 4G a medias, una foto de 3 MB tarda y el organizador tiene que ver que avanza.

export interface RespuestaDeLaSubida {
  /** 0 = sin respuesta (sin señal). */
  status: number
  body: unknown
}

export interface Subida {
  promesa: Promise<RespuestaDeLaSubida>
  cancelar: () => void
}

/** Lanza la subida. `alAvanzar` recibe 0–100. Cancelada, la promesa rechaza con un `DOMException` «AbortError». */
export function subirConProgreso(url: string, form: FormData, alAvanzar: (porcentaje: number) => void): Subida {
  const xhr = new XMLHttpRequest()
  const promesa = new Promise<RespuestaDeLaSubida>((resolve, reject) => {
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && e.total > 0) alAvanzar(Math.min(100, Math.round((e.loaded / e.total) * 100)))
    }
    xhr.onload = () => {
      let body: unknown = null
      try { body = JSON.parse(xhr.responseText) } catch { body = null }
      resolve({ status: xhr.status, body })
    }
    xhr.onerror = () => resolve({ status: 0, body: null })
    xhr.onabort = () => reject(new DOMException('Subida cancelada', 'AbortError'))
    xhr.open('POST', url)
    xhr.send(form)
  })
  return { promesa, cancelar: () => xhr.abort() }
}
