// Nombre de una ficha FedeGolf tal como lo muestra el selector de canchas: «C.G. Los Leones - Los Leones (VARONES)»
// → club «C.G. Los Leones», recorrido «Los Leones». Movido tal cual desde CourseSelector.tsx para que
// useCanchasGuardadas arme las entradas con la MISMA clave (club + recorrido) que el catálogo del selector.
// Pendiente: migrar a la fuente de src/golf/courses (gender-variant / course-name), ver docs/REORDENAMIENTO_TRACKING.md.

export function cleanCourseName(nombre: string): { displayName: string; clubName: string } {
  const dashIdx = nombre.indexOf(' - ')
  let clubName = ''
  let coursePart = nombre

  if (dashIdx !== -1) {
    clubName = nombre.substring(0, dashIdx).trim()
    coursePart = nombre.substring(dashIdx + 3).trim()
  }

  // Remove gender suffixes
  coursePart = coursePart
    .replace(/\s*\(VARONES\)\s*/i, '')
    .replace(/\s*\(DAMAS\)\s*/i, '')
    .trim()

  return { displayName: coursePart || clubName, clubName }
}

export function isDamas(nombre: string): boolean {
  return /\(DAMAS\)/i.test(nombre)
}
