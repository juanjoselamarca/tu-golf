# PROTECCIÓN ANTI-CAÍDA — archivos protegidos

> Detalle movido desde `CLAUDE.md` el 02-oct-2026 (texto original, sin cambios). CLAUDE.md conserva la regla resumida y apunta acá.

Después del incidente del 25-mar-2026 (refactor del Navbar tumbó la app entera en producción), estas reglas son ABSOLUTAS:

### Archivos protegidos — nunca modificar sin el protocolo completo

- `src/components/Navbar.tsx` — global en TODAS las páginas
- `src/app/layout.tsx` — layout raíz
- `src/proxy.ts` — proxy de auth (antes se llamaba `middleware.ts`)
- `src/lib/supabase.ts` — cliente Supabase

### Protocolo para tocar archivos protegidos

1. Explicar al usuario qué se cambia y por qué
2. Cambio MÍNIMO necesario, no refactorizar
3. `npm run test` ANTES del commit (canarios detectan patrones peligrosos)
4. `npm run build` ANTES del commit
5. Si es Navbar: verificar que `onAuthStateChange` NO sea async
6. Commit individual (no mezclar con otros cambios)
7. Push, merge y promoción (`npm run promover`, Max o Juanjo); esperar confirmación de Juanjo de que prod funciona

### Patrones PROHIBIDOS en Navbar

- `onAuthStateChange(async ...)` — causó la caída del 25-mar
- `async function` dentro de `useEffect` de auth — causó la caída del 25-mar
- Cualquier `await` que pueda bloquear el render inicial

### Barra de estado de iOS en `layout.tsx`

`apple-mobile-web-app-status-bar-style` y `appleWebApp.statusBarStyle` van en `default`, nunca `black-translucent`.
Apple la dejó obsoleta y la app instalada no soporta contenido bajo la barra de estado: en iOS 27 el sistema
difumina esa franja y se come la parte de arriba del Navbar (WebKit bugs 317153 y 325807; probado en iPhone el
08-dic-2026). Con `default`, la app instalada pinta la barra de estado con el color de fondo de la página (no con
`theme-color`), lo toma al abrir y no lo actualiza al cambiar de tema en vivo. Por eso el fondo del menú de arriba
(`navBg` en `src/components/nav/nav-theme.ts`) es `PAGE_BG`, el mismo `--bg` de `globals.css`: con otro color se ve
flotando bajo la barra. Por lo mismo, las pantallas sin ese menú (login, registro, scorers, `/planes`, coach) parten
con `--bg` y siguen el tema. Lo cuidan tres canarios en `src/__tests__/canary-stability.test.ts`.

### Pre-push hook automático

`scripts/git-hooks/pre-push` (versionado; `npm install` lo activa con `core.hooksPath`) bloquea push si TS tiene errores, tests fallan, build falla o el código pide columnas que no existen en la BD. NO desactivar sin aprobación explícita de Juanjo.
