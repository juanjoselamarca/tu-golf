// Sin 'use client': un Server Component puede llamar a buttonClassName para pintar un Link como botón.

export type Variant = 'commit' | 'nav' | 'ghost' | 'destructive'
export type Size = 'sm' | 'md' | 'lg'

// Nota: el token de Tailwind config se llama `gold` (no `brand`).
// El alias semántico `brand` existe solo en CSS vars (--brand).
/** Anillo de foco de teclado de los botones; también para una tarjeta entera que es un enlace. */
export const FOCO_VISIBLE =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--brand-on-bg)] focus-visible:ring-offset-2'

const BASE =
  'inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-colors ' +
  `${FOCO_VISIBLE} ` +
  'select-none'

const SIZES: Record<Size, string> = {
  sm: 'h-10 px-4 text-sm min-w-[44px]',
  md: 'h-12 px-5 text-base min-w-[44px]',
  lg: 'h-14 px-6 text-base min-w-[44px]',
}

// Oro COMO TEXTO va con --brand-on-bg (`text-gold-text`), nunca `text-gold`:
// #c4992a sobre blanco da 2.65:1 y reprueba WCAG AA; --brand-on-bg da
// 5.06:1 en claro y 6.47:1 en oscuro. El borde de `nav` usa el mismo token
// (con `border-gold/60` medía 1.74:1 en claro), igual que el CTA de UpsellCard.
// `commit` rellena con el mismo dorado por tema y su texto encima: blanco en claro (5.06:1), navy en oscuro
// (7.35:1). Hover y presionado oscurecen con brillo; bajar la opacidad aclaraba el fondo y el blanco caía a 4.1:1.
const VARIANTS: Record<Variant, string> = {
  commit:
    'bg-[color:var(--brand-on-bg)] text-[color:var(--on-brand-on-bg)] hover:brightness-95 active:brightness-90 shadow-sm',
  nav:
    'bg-transparent text-gold-text border border-[color:var(--brand-on-bg)] hover:bg-gold/10 active:bg-gold/20',
  ghost:
    'bg-transparent text-gold-text hover:bg-gold/10 active:bg-gold/20',
  destructive:
    'bg-red-600 text-white hover:bg-red-700 active:bg-red-800',
}

/** Las clases de un Button, para un `Link` que navega pero tiene que verse y enfocarse como botón. */
export function buttonClassName({ variant = 'commit', size = 'md', fullWidth = false }: {
  variant?: Variant
  size?: Size
  fullWidth?: boolean
} = {}): string {
  return `${BASE} ${SIZES[size]} ${VARIANTS[variant]} ${fullWidth ? 'w-full' : ''}`
}
