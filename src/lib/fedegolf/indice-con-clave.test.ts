import { afterEach, describe, expect, it, vi } from 'vitest'
import { fedegolfGetIndiceConClave } from './indice-con-clave'

const LVA = 'a'.repeat(32)

/** fedegolf.cl desde el 18-dic-2026: el índice solo sale con la cookie que deja el login de página. */
function fedegolfFalso() {
  return vi.fn(async (url: string, init: RequestInit = {}) => {
    const cookie = (init.headers as Record<string, string> | undefined)?.Cookie
    if (url.endsWith('/json.php')) {
      return cookie === 'PHPSESSID=autenticada'
        ? new Response(JSON.stringify({ indice: '8.3' }), { status: 302 })
        : new Response(null, { status: 302, headers: { location: 'https://www.fedegolf.cl?redirect=/x' } })
    }
    return init.method === 'POST'
      ? new Response('', { status: 200, headers: { 'set-cookie': 'PHPSESSID=autenticada; path=/' } })
      : new Response(`<input name="lva" value="${LVA}">`, { status: 200, headers: { 'set-cookie': 'PHPSESSID=anonima; path=/' } })
  })
}

describe('fedegolfGetIndiceConClave', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('regresión 18-dic-2026: abre la sesión del socio y trae el índice con ella', async () => {
    const f = fedegolfFalso()
    vi.stubGlobal('fetch', f)
    await expect(fedegolfGetIndiceConClave('1-9', 'clave')).resolves.toEqual({ rut: '1-9', indice: 8.3 })
    expect(f).toHaveBeenCalledTimes(3)
  })
})
