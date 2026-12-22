# Respaldos de la base de producción

> Creado el 03-oct-2026 tras el incidente del 02-oct (base congelada 4 h). El proyecto está en el **plan
> FREE de Supabase: no tiene ningún backup ni PITR**. Este respaldo es lo único que permite volver atrás.

## Qué se respalda y dónde

- **Script:** `scripts/respaldo/respaldo-diario.mjs` (`exec_sql` en solo lectura con la service key; no necesita la clave de Postgres ni el token de la Management API).
- **Qué:** todas las tablas de `public` y de `respaldos` (schemas en `SCHEMAS_RESPALDADOS`) + `auth.users` y
  `auth.identities` (lista en `scripts/respaldo/tablas-auth.mjs`), como JSON comprimido,
  una carpeta por día con `_manifiesto.json` (`completo`, filas y bytes por tabla, migraciones aplicadas). Sin los
  tokens de un solo uso de `auth.users` (vuelven como `''` al restaurar). `auth.mfa_factors` no se respalda: un factor TOTP
  sin su secreto deja al usuario fuera; si algún día hay factores, el usuario re-enrola. El esquema NO va en el
  respaldo: está en `supabase/migrations/`.
- **Dónde:** `%USERPROFILE%\OneDrive\GolfersPlus-Respaldos\AAAA-MM-DD\`. OneDrive lo sube a la nube (copia fuera de
  Supabase y fuera del PC). **Nunca dentro del repo: el repo es público** y el respaldo trae emails y hashes; el
  script aborta si el destino está dentro de un repo git.
- **Verificación:** cada tabla se exporta con su `count(*)` en la misma consulta; si no calzan, error.
- **Límite:** cada tabla es una consulta con el techo de 8 s de PostgREST (statement_timeout). Medido el 13-oct-2026: la
  más lenta tarda 0,3 s (`knowledge_chunks`, 10 MB). Si una tabla crece y lo pasa, el respaldo sale incompleto con aviso.
- **Si falla:** aviso por Telegram con el motivo; el manifiesto queda con `completo: false`.
- **Retención:** 30 días, y solo si el respaldo del día salió completo (nunca se borran respaldos buenos para dejar
  solo incompletos). Solo borra carpetas con `_manifiesto.json`.
- **Carga:** pausa de 2 s entre tablas (~4-5 min en total). La primera corrida sin pausa degradó la base free.

## Cuándo corre

Tarea de Windows `GolfersPlus-Respaldo-Diario`, todos los días a las **06:30** (después de los agentes nocturnos,
antes de que se juegue). > **Ojo con cmd:** el `if` va entre paréntesis. Sin ellos (`if not exist X mkdir X & node …`) el `& node` queda DENTRO
> del `if`: con la carpeta ya creada, cmd se salta el respaldo y la tarea igual informa éxito (pasó el 03-oct). Tras
> registrar, verificar que `_log.txt` crece y que `_manifiesto.json` tiene la hora de la corrida.

`-StartWhenAvailable`: si el PC estaba apagado a esa hora, corre apenas se prende. La tarea
corre con la sesión de Juanjo iniciada; un reinicio sin login no respalda ese día. Registrarla (PowerShell):

```powershell
$repo = "C:\dev\tu-golf"
$cmd = '/c (if not exist "%USERPROFILE%\OneDrive\GolfersPlus-Respaldos" mkdir "%USERPROFILE%\OneDrive\GolfersPlus-Respaldos") & node --env-file=.env.local scripts\respaldo\respaldo-diario.mjs >> "%USERPROFILE%\OneDrive\GolfersPlus-Respaldos\_log.txt" 2>&1'
$a = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument $cmd -WorkingDirectory $repo
$t = New-ScheduledTaskTrigger -Daily -At 06:30
$s = New-ScheduledTaskSettingsSet -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 30)
Register-ScheduledTask -TaskName 'GolfersPlus-Respaldo-Diario' -Action $a -Trigger $t -Settings $s -Force
```

## Restaurar

`scripts/respaldo/restaurar.mjs` resuelve lo que el SQL ingenuo no:
- **Columnas:** solo las que trae el respaldo y no son generadas (Postgres recalcula `courses.nombre_canonico`,
  `knowledge_chunks.tsv`, `auth.users.confirmed_at`…). Una columna agregada después del respaldo toma su DEFAULT en
  vez de NULL. Los tokens de `auth.users` vuelven como `''` (GoTrue no acepta NULL ahí: el login fallaría).
- **Identity** (`pattern_observations.id`, `external_priors_*`): `OVERRIDING SYSTEM VALUE`, y tras aplicar se
  sincronizan las secuencias.
- **Tamaño:** la Management API rechaza cuerpos grandes (413): va por lotes de ~1 MB.
- **Prueba sin escribir:** por defecto carga cada lote en una tabla **temporal de sesión** (no visible por la API,
  desaparece con la conexión) y cuenta. Probado el 03-oct: knowledge_chunks 420/420 (11 lotes), courses 193/193,
  pattern_observations 588/588, profiles 88/88, auth.users 88/88 sin tokens NULL, auth.identities 88/88.

**Token a demanda.** Restaurar escribe por la Management API, y ningún `.env.local` tiene token. Juanjo crea uno en
el dashboard (Account → Access Tokens): acotado al proyecto de prod, con permiso Database de lectura y escritura. Lo
deja en la variable `SUPABASE_ACCESS_TOKEN` de esa terminal, nunca en `.env.local`, y lo revoca al terminar.

```bash
node --env-file=.env.local scripts/respaldo/restaurar.mjs --tabla public.courses [--fecha AAAA-MM-DD] [--ids a,b]
```

**Schemas restaurables:** `public.*`, `auth.*` y `respaldos.*`. En `respaldos` viven las copias que toma una
migración antes de anular datos (la primera, `respaldos.yardaje_blanco_dorado_20261222`): son las que más
falta hace poder restaurar, porque son la ÚNICA copia de ese dato. El respaldo diario las levanta junto a `public`
(la lista de schemas vive en `scripts/respaldo/tablas-auth.mjs` → `SCHEMAS_RESPALDADOS`, y la usan el dump y este
script: por eso agregar un schema lo deja respaldado y restaurable de una).

**Devolver a producción un dato que guardó una migración.** `restaurar.mjs --tabla respaldos.<copia>` solo repone filas
en la TABLA DE RESPALDO; el dato vuelve a su lugar con una migración por PR, la única vía por la que Claude escribe en
prod. Sin `--fecha` usa el último respaldo que trae la copia entera (el de más filas).

**Si una copia pierde filas,** el respaldo avisa todos los días y no borra los viejos hasta que se restaure. Si ya no
hace falta, se elimina con `DROP TABLE` por migración (avisa un solo día); recortarla deja el aviso encendido. Si era la
última copia, la misma migración elimina también el schema (`DROP SCHEMA respaldos`): vacío, avisa todos los días.

- Paso 0, solo si la copia ya no existe (el script sale con `no existe en la base`: no crea tablas). Por migración:

```sql
create schema if not exists respaldos;
revoke all on schema respaldos from public, anon, authenticated;
create table respaldos.yardaje_blanco_dorado_20261222 (
  id uuid primary key, course_id uuid, numero int, recorrido text, yardaje_blanco int
);
alter table respaldos.yardaje_blanco_dorado_20261222 enable row level security;
revoke all on respaldos.yardaje_blanco_dorado_20261222 from public, anon, authenticated;
```

- Paso 1, si a la copia le faltan filas: `restaurar.mjs --tabla respaldos.yardaje_blanco_dorado_20261222 --aplicar`.
- Paso 2, de la copia a la tabla real, por migración:

```sql
-- paso 2: del respaldo a la tabla real
update course_holes h
set yardaje_blanco = r.yardaje_blanco
from respaldos.yardaje_blanco_dorado_20261222 r
where r.id = h.id
  and h.yardaje_blanco is null          -- no pisa lo que una re-ingesta ya recuperó
  and h.yardaje_verificado_at is null;  -- ni lo que alguien auditó a mano en la cancha
```

Las dos guardas del `where` no son decorativas y por eso el SQL va completo acá: sin ellas el UPDATE toca las 324
filas. Si la re-ingesta recupera unas canchas y no otras, alguien copia esto meses después para rescatar las que
faltan y, de paso, le devuelve el yardaje del DORADO a canchas cuyo blanco ya estaba bueno. En un hoyo con
`yardaje_verificado_at` ese número sale al scorer en cancha, que es exactamente lo que la migración vino a cerrar.
Es la misma disciplina de la migración: tocar solo las filas que están como se las dejó.

Para esa copia en particular, el camino bueno es re-ingestar las canchas con el mapeo ya corregido
(`docs/CATALOGO_CANCHAS_PENDIENTES.md`): el UPDATE de arriba devolvería las yardas del tee DORADO a la columna del
blanco, que es exactamente el bug que la migración vino a cerrar. Sirve solo si la re-ingesta no recupera el dato y
se decide que un número aproximado es mejor que `null`.


**Restaurar en prod** es escritura sobre datos de usuarios (zona crítica): revisar el SQL con `--mostrar-sql`, pasarlo
por `revisor-fable` y recién ahí `--aplicar`.
- `--modo faltantes` (default): inserta solo filas cuyo id no existe (lo típico: "alguien borró algo").
- `--modo actualizar`: pisa filas existentes con el dato del respaldo. **Exige `--ids`**: sin filtro devolvería la
  tabla entera al día del respaldo y borraría todo lo escrito desde entonces.

**Recuperar una cuenta borrada.** El usuario de la Management API no es superuser y no puede apagar triggers:
restaurar `auth.users` dispara `on_auth_user_created`, que crea un `profiles` vacío.
1. `--tabla auth.users --ids <id> --aplicar` (imprime los ids escritos).
2. `--tabla auth.identities --ids <id de la identidad> --aplicar`.
3. `--tabla public.profiles --modo actualizar --ids <id> --aplicar` (pisa el perfil vacío con el real).
4. Las tablas hijas que se hayan borrado en cascada (rondas, historial…), en modo `faltantes`.
