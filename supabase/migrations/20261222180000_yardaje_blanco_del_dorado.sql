-- En 10 canchas activas `yardaje_blanco` guarda, hoyo por hoyo, las yardas del tee DORADO: la ingesta mandaba el dorado
-- a esa columna porque `course_holes` solo tiene cuatro. Corregido en `src/scripts/lib/columna-de-yardaje.ts` (mismo PR).
-- Son Cachagua, las seis combinaciones de Las Brisas de Santo Domingo, Hacienda Chicureo y Marbella Pacífico Sur -
-- Andes Pro (DAMAS y VARONES). Reverificado en prod el 22-dic-2026: 180 hoyos, ninguno auditado.
--
-- Queda en null y no en el valor correcto porque las yardas del blanco no están en ninguna parte. Hoy nadie las ve: el
-- scorer solo muestra yardajes con `yardaje_verificado_at`. Se vuelven a llenar al re-ingestar esas canchas
-- (docs/CATALOGO_CANCHAS_PENDIENTES.md).
--
-- Se respaldan antes, en la misma transacción, en el schema `respaldos` (PostgREST no lo expone): es la única copia de
-- las yardas por hoyo del dorado. El UPDATE solo toca las filas respaldadas, así las guardas se escriben una vez:
--   1. la cancha tiene dorado y blanco con totales DISTINTOS,
--   2. la suma de `yardaje_blanco` es exactamente el total del dorado,
--   3. la cancha no tiene ningún hoyo auditado.
-- Al re-correr no cambia nada: el respaldo ya existe y las filas ya están en null.
-- Rollback: supabase/migrations/rollback/20261222_yardaje_blanco_del_dorado_rollback.sql

create schema if not exists respaldos;
revoke all on schema respaldos from public, anon, authenticated;

create table if not exists respaldos.yardaje_blanco_dorado_20261222 as
select h.id, h.course_id, h.numero, h.recorrido, h.yardaje_blanco
from course_holes h
where h.yardaje_blanco is not null
  and h.course_id in (
    select c.id
    from courses c
    join (
      select course_id,
             sum(yardaje_blanco) as suma_blanco,
             count(*) filter (where yardaje_blanco is not null) as hoyos_blanco,
             count(*) filter (where yardaje_verificado_at is not null) as auditados
      from course_holes
      group by course_id
    ) s on s.course_id = c.id
    join (
      select course_id,
             max(yardaje_total) filter (where lower(nombre) like 'dorado%') as tee_dorado,
             max(yardaje_total) filter (where lower(nombre) like 'blanco%') as tee_blanco
      from course_tees
      group by course_id
    ) t on t.course_id = c.id
    where t.tee_dorado is not null
      and t.tee_blanco is not null
      and t.tee_dorado <> t.tee_blanco
      and s.hoyos_blanco >= 9
      and s.suma_blanco = t.tee_dorado
      and s.auditados = 0
  );

-- `restaurar.mjs` no restaura una tabla sin PK, y `create table as` no hereda ninguna. Guardada porque
-- `add primary key` no es idempotente.
do $$
begin
  if not exists (
    select 1 from pg_index
    where indrelid = 'respaldos.yardaje_blanco_dorado_20261222'::regclass
      and indisprimary
  ) then
    alter table respaldos.yardaje_blanco_dorado_20261222 add primary key (id);
  end if;
end $$;

alter table respaldos.yardaje_blanco_dorado_20261222 enable row level security;
revoke all on respaldos.yardaje_blanco_dorado_20261222 from public, anon, authenticated;

comment on table respaldos.yardaje_blanco_dorado_20261222 is
  'Yardas que yardaje_blanco guardaba del tee dorado antes de anularlas (22-dic-2026). Único origen de ese dato si la re-ingesta no lo recupera.';

update course_holes h
set yardaje_blanco = null
from respaldos.yardaje_blanco_dorado_20261222 r
where r.id = h.id
  and h.yardaje_blanco = r.yardaje_blanco
  and h.yardaje_verificado_at is null;
