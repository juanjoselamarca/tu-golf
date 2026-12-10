// Lo que se comparte de un evento de dos formatos (la portada): fuente única para la portada (Server Component) y la
// cabecera del en vivo (cliente). Vive fuera de un módulo 'use client' para que el servidor pueda llamarla.
import { rutaDelEvento } from '@/golf/torneo/entrada-del-evento'
import { followTournamentText } from '@/golf/share/copy'
import { SITE_URL } from '@/lib/site-url'
import type { SharePayload } from '@/golf/share/types'

export function payloadParaSeguirElEvento(evento: { nombre: string; slug: string }): SharePayload {
  return { title: evento.nombre, text: followTournamentText(evento.nombre), url: `${SITE_URL}${rutaDelEvento(evento.slug)}` }
}
