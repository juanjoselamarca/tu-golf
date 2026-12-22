-- En 18 fichas activas `yardaje_blanco` guarda, hoyo por hoyo, las yardas del tee DORADO: la ingesta mandaba el dorado a
-- esa columna porque `course_holes` solo tiene cuatro. Corregido en `src/scripts/lib/columna-de-yardaje.ts` (mismo PR).
-- Son Cachagua, las seis combinaciones de Las Brisas de Santo Domingo, Hacienda Chicureo y Marbella Pacífico Sur -
-- Andes Pro, cada una en DAMAS y VARONES. Reverificado en prod el 22-dic-2026: 324 hoyos, ninguno auditado.
--
-- Queda en null: hoy nadie ve esas yardas (el scorer solo muestra las que tienen `yardaje_verificado_at`) y se vuelven a
-- llenar al re-ingestar (docs/CATALOGO_CANCHAS_PENDIENTES.md). Las del blanco de Las Brisas Norte y Sur están en las
-- fichas de 9 hoyos del club, pero no se copian: el orden de los nueves de la ficha de 18 no calza con su nombre.
--
-- Se respaldan antes, en la misma transacción, en el schema `respaldos` (PostgREST no lo expone): es la única copia de
-- las yardas por hoyo del dorado. El UPDATE solo toca las filas respaldadas, así las guardas se escriben una vez:
--   1. la cancha tiene dorado y blanco con totales DISTINTOS y `yardaje_blanco` suma exactamente el total del dorado, o
--      es la ficha gemela (DAMAS, sin tee dorado propio): los mismos números hoyo por hoyo que una de las anteriores,
--   2. la ficha no tiene ningún hoyo auditado.
-- Re-correrla antes de una re-ingesta no cambia nada. Después no se re-corre: anularía el hoyo cuyo blanco bueno mide lo
-- mismo que el dorado (pasa en pares 3).
-- Rollback: supabase/migrations/rollback/20261222_yardaje_blanco_del_dorado_rollback.sql

create schema if not exists respaldos;
revoke all on schema respaldos from public, anon, authenticated;

create table if not exists respaldos.yardaje_blanco_dorado_20261222 as
with fichas as (
  select course_id,
         sum(yardaje_blanco) as suma_blanco,
         array_agg(yardaje_blanco order by numero, recorrido) as yardas
  from course_holes
  group by course_id
  having count(yardaje_blanco) >= 9
     and count(yardaje_verificado_at) = 0
),
totales as (
  select course_id,
         max(yardaje_total) filter (where lower(nombre) like 'dorado%') as tee_dorado,
         max(yardaje_total) filter (where lower(nombre) like 'blanco%') as tee_blanco
  from course_tees
  group by course_id
),
con_dorado as (
  select f.yardas
  from fichas f
  join totales t on t.course_id = f.course_id
  where t.tee_dorado <> t.tee_blanco
    and f.suma_blanco = t.tee_dorado
)
select h.id, h.course_id, h.numero, h.recorrido, h.yardaje_blanco
from course_holes h
join fichas f on f.course_id = h.course_id
where h.yardaje_blanco is not null
  and f.yardas in (select yardas from con_dorado);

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
