// src/lib/auth/pista-de-sesion.ts
//
// «Pista de sesión» del Inicio (`/`): la portada es estática (la misma para todos, cacheada en el edge), pero quien
// tiene sesión no debe ver «Crear cuenta gratis». Antes de pintar, un script inline mira si hay cookie de sesión de
// Supabase (`sb-<ref>-auth-token`, o sus trozos `.0`, `.1` de `@supabase/ssr`) y marca `<html data-sesion>`; el CSS
// muestra lo de cada uno. Es solo una pista: cuando AuthContext confirma la sesión, `SesionDelInicio` la corrige (una
// cookie vencida deja de marcar). El visitante sin sesión no ve ningún salto: su HTML ya es el suyo.

/** El atributo de `<html>` que marca «hay sesión». Lo leen `.solo-anonimo` / `.solo-con-sesion` (marketing.css). */
export const ATRIBUTO_SESION = 'data-sesion'

/** Cookie de sesión de `@supabase/ssr` (entera o en trozos). No toma `…-auth-token-code-verifier` (PKCE, sin sesión). */
const COOKIE_DE_SESION = /(?:^|;\s*)sb-[^=;]+-auth-token(?:\.\d+)?=[^;]/

export function hayCookieDeSesion(cookies: string): boolean {
  return COOKIE_DE_SESION.test(cookies)
}

/** El script inline (antes del primer pintado). Nunca lanza: sin cookies legibles, queda la vista sin sesión. */
export const SCRIPT_PISTA_DE_SESION =
  `(function(){try{if(${COOKIE_DE_SESION.toString()}.test(document.cookie))` +
  `document.documentElement.setAttribute('${ATRIBUTO_SESION}','')}catch(e){}})();`
