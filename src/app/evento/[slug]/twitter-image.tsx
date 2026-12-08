import { imagenDelEvento } from './imagen-del-evento'

export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'
export const alt = 'Golfers+ · torneo de golf'

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  return imagenDelEvento((await params).slug)
}
