'use client'

import { useLayoutEffect, useSyncExternalStore } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { ATRIBUTO_SESION, SCRIPT_PISTA_DE_SESION, hayCookieDeSesion } from '@/lib/auth/pista-de-sesion'

const sinSuscripcion = () => () => {}

/**
 * Marca `<html data-sesion>` para que el Inicio (estático, igual para todos) muestre a quien tiene sesión lo suyo
 * (`.solo-con-sesion`) y no «Crear cuenta gratis» (`.solo-anonimo`). Va primero dentro de la portada:
 *  - Carga completa: el script inline corre antes de pintar el resto y marca según la cookie de sesión (sin destello).
 *    Solo se emite en el servidor y al hidratar; al navegar dentro de la app React no ejecuta scripts, ahí manda el efecto.
 *  - Cuando AuthContext ya sabe la sesión, la marca queda como dice él (una sesión cerrada deja de marcar). Solo se
 *    quita si además ya no hay cookie: sin red y con el token vencido AuthContext dice «sin sesión» aunque la haya.
 *    Con `user` es obligatorio marcar aunque no haya cookie (sesión guardada en otro almacén).
 */
export default function SesionDelInicio() {
  const { user, loading } = useAuth()
  // true en el servidor y al hidratar; false en el cliente después (y al llegar navegando).
  const conScript = useSyncExternalStore(sinSuscripcion, () => false, () => true)

  useLayoutEffect(() => {
    if (loading) return
    const html = document.documentElement
    if (user) html.setAttribute(ATRIBUTO_SESION, '')
    else if (!hayCookieDeSesion(document.cookie)) html.removeAttribute(ATRIBUTO_SESION)
  }, [user, loading])

  return conScript ? <script dangerouslySetInnerHTML={{ __html: SCRIPT_PISTA_DE_SESION }} /> : null
}
