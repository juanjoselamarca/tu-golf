-- Rollback of 20261208000000_lb_open_2026_admin_max.sql: removes Max as admin of both tournaments of «LB OPEN 2026».
DELETE FROM public.tournament_members
WHERE user_id = 'eb64a667-48c2-4883-a828-7afe44c96efd'
  AND tournament_id IN ('51a6f4d6-30fc-4ae6-9ebd-66c27bf58940', 'bbeb2c9b-5e5d-4099-b574-61edefa72c01');
