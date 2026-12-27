import { esFedegolfError } from './http'

/**
 * ¿FedeGolf rechaza la clave guardada? El login de página no dice por qué falló, así que se
 * confirma con UN login JSON (`verificarClave`). Solo un rechazo explícito es true: FedeGolf
 * caído o respondiendo raro no es culpa de la clave. Lo usan el sync de índice y el de tarjetas.
 */
export async function fedegolfRechazaLaClave(
  verificarClave: (rut: string, password: string) => Promise<unknown>,
  rut: string,
  password: string,
): Promise<boolean> {
  try {
    await verificarClave(rut, password)
    return false
  } catch (err) {
    return esFedegolfError(err, 'credenciales')
  }
}
