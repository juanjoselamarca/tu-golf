/** Destinos de los CTA del home. El torneo de ejemplo es el demo público (Copa Golfers+ Chile). */
export const HOME_LINKS = {
  register: '/register',
  torneoEjemplo: '/torneo/demo-copa-chile-2026',
  /** Caso real: la Copa LB Ryder (pública). NO enlazar /evento/lb-open-2026-mxdp3lq0 mientras la Copa Padre e
   *  Hijo siga en borrador: para un visitante sin sesión la portada del evento es un 404 (RLS exige los dos
   *  torneos públicos). Verificar en incógnito por contenido, no por código HTTP (la ruta hace streaming).
   *  La ficha enlazada no debe ofrecer inscripción pública: la Ryder la inscribe el comité (9-dic: «Te inscribe
   *  el comité», cupo 12/12). Si se cambia el destino, revisar eso antes de promover. */
  lbOpen: '/torneo/lb-ryder-2026-mxdp0hvd',
} as const
