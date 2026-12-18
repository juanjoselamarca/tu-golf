/** Forma de los datos extra de la invitación, sin dependencias de servidor (la usa el hook del cliente). */
export interface DatosDeLaInvitacion {
  /** Los dos equipos de la copa en el orden del motor (A, B); null si no es copa o no se pudo leer. */
  equipos: { A: string; B: string } | null
}

export const SIN_DATOS_DE_LA_INVITACION: DatosDeLaInvitacion = { equipos: null }
