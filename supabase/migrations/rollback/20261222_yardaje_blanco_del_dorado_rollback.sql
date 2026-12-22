-- Rollback de 20261222180000_yardaje_blanco_del_dorado: devuelve a `yardaje_blanco` los números que tenía (las yardas del
-- dorado). No pisa lo que una re-ingesta ya recuperó ni un hoyo auditado. La copia en `respaldos` se queda.
update course_holes h
set yardaje_blanco = r.yardaje_blanco
from respaldos.yardaje_blanco_dorado_20261222 r
where r.id = h.id
  and h.yardaje_blanco is null
  and h.yardaje_verificado_at is null;
