-- Plan Pro para las dos cuentas que organizan el LB Open del 10-dic (decisión de Juanjo, 03-dic-2026).
-- Sin Pro, el servidor rechaza crear un torneo Match Play Neto (checkModoAccess), que es el formato de la Ryder.
-- Solo datos: no cambia el esquema. Idempotente. Donde las cuentas no existen (CI, base de pruebas) no toca nada.

UPDATE public.profiles
SET subscription_tier = 'pro', subscription_status = 'active'
WHERE id IN (
  '98c5cb7a-1c0b-4a64-a773-8bd013a92317',
  'eb64a667-48c2-4883-a828-7afe44c96efd'
)
AND subscription_tier = 'free';
