-- Rollback de 20261206100000_plan_pro_organizadores_lb_open.sql: las dos cuentas vuelven a Free (su plan al 03-dic-2026).
-- Los torneos Neto ya creados no cambian: el plan solo se revisa al crearlos.

UPDATE public.profiles
SET subscription_tier = 'free', subscription_status = 'active'
WHERE id IN (
  '98c5cb7a-1c0b-4a64-a773-8bd013a92317',
  'eb64a667-48c2-4883-a828-7afe44c96efd'
)
AND subscription_tier = 'pro';
