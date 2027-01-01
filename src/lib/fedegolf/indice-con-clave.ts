/**
 * Índice oficial de un socio a partir de su RUT y su clave guardada: abre su sesión de
 * página y consulta el índice con ella. Lo usan el sync, el cron y la vinculación.
 */
import type { FedegolfIndice } from './types'
import { fedegolfGetIndice } from './client'
import { fedegolfPageLogin } from './page-login'

export async function fedegolfGetIndiceConClave(rut: string, password: string): Promise<FedegolfIndice> {
  return fedegolfGetIndice(await fedegolfPageLogin(rut, password), rut)
}
