-- Rollback de 20261206100000_plan_pro_organizadores_lb_open.sql: las dos cuentas vuelven a Free (su plan al 03-dic-2026).
-- El formato Neto de los torneos ya creados no cambia, pero modo TV, cupo, colaboradores y asistente IA se revisan en
-- vivo contra el plan del organizador: NO correr antes ni durante un evento de estas cuentas.
-- Tampoco si alguna de las dos contrató Pro después del 03-dic-2026 (la bajaría a Free).

UPDATE public.profiles
SET subscription_tier = 'free', subscription_status = 'active'
WHERE id IN (
  '98c5cb7a-1c0b-4a64-a773-8bd013a92317',
  'eb64a667-48c2-4883-a828-7afe44c96efd'
)
AND subscription_tier = 'pro';
