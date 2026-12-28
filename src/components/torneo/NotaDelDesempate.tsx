// src/components/torneo/NotaDelDesempate.tsx
//
// La línea bajo una tabla de posiciones que separó a empatados: con qué tramos y, en neto, cómo se restan los golpes.
// El texto sale del motor (`notaDelDesempate` / `notaDelTablero`). Sin desempatados no hay línea.

export function NotaDelDesempate({ texto }: { texto: string | null }) {
  if (!texto) return null
  return (
    <p
      data-testid="nota-desempate"
      style={{
        margin: 0, padding: '10px 14px 12px', fontFamily: "var(--font-dm-sans, 'DM Sans', sans-serif)",
        fontSize: '13px', lineHeight: 1.4, color: 'var(--text-2)',
      }}
    >
      {texto}
    </p>
  )
}
