'use client'
import { FONT_SIZE } from '@/lib/font-size'

/**
 * Estilos del markdown del coach + animaciones del spinner (idéntico al original
 * page.tsx:763-790). Extraído para no inflar la page.
 */
export function ChatStyles() {
  return (
    <style>{`
      @keyframes pulse {
        0%, 100% { opacity: 1; }
        50% { opacity: 0.5; }
      }
      @keyframes taigerPulse {
        0%, 100% { transform: scale(1); opacity: 1; }
        50% { transform: scale(1.4); opacity: 0.4; }
      }
      .taiger-input:focus-visible { outline: 2px solid var(--brand-on-bg); outline-offset: -1px; }
      .taiger-md > *:first-child { margin-top: 0; }
      .taiger-md > *:last-child { margin-bottom: 0; }
      .taiger-md p { margin: 0 0 10px 0; }
      .taiger-md strong { color: var(--coach-brass); font-weight: 600; }
      .taiger-md em { color: var(--text-2); }
      .taiger-md ul, .taiger-md ol { margin: 6px 0 10px 0; padding-left: 20px; }
      .taiger-md li { margin: 2px 0; }
      .taiger-md h1, .taiger-md h2, .taiger-md h3 {
        margin: 12px 0 6px 0; font-size: ${FONT_SIZE.body}px; color: var(--coach-brass); font-weight: 600;
      }
      .taiger-md code {
        background: var(--surface-border); padding: 1px 6px;
        border-radius: 4px; font-size: ${FONT_SIZE.caption}px;
      }
      .taiger-md hr {
        border: none; border-top: 1px solid rgba(196,153,42,0.25); margin: 12px 0;
      }
      .taiger-md a { color: var(--brand-on-bg); }
    `}</style>
  )
}
