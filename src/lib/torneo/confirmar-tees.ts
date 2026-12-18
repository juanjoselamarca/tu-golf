// Copy compartido de «Confirmar los N sugeridos» entre la ruta (`/api/torneos/[slug]/players/tees`) y el panel.
// Vive acá y no en `src/lib/data/` porque el panel es cliente y ese módulo arrastra el acceso a la base.

/** Lo que ve el organizador si la confirmación no se guardó (caída de la base o sin señal). */
export const MENSAJE_NO_SE_CONFIRMARON = 'No se pudieron confirmar los tees. Revisa la señal e intenta de nuevo.'

/** 409 de la ruta si el torneo ya empezó: el panel quedó viejo (el botón solo aparece antes de iniciar). */
export const MENSAJE_TEES_TORNEO_YA_EMPEZO = 'El torneo ya empezó. Recarga la página para ver los tees de cada jugador.'
