/** Destinos de los CTA del home. El torneo de ejemplo es el demo público (Copa Golfers+ Chile). */
export const HOME_LINKS = {
  register: '/register',
  /** Con sesión, el CTA principal lleva a Mi Golf en lugar de crear cuenta. */
  miGolf: '/dashboard',
  torneoEjemplo: '/torneo/demo-copa-chile-2026',
} as const
