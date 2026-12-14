-- Carga de configuración de Visitas (después de aplicar las migraciones). Se ejecuta con psql o con la consola SQL de
-- Supabase por una persona autorizada. NO guardar valores reales en el repositorio.
--   psql "$DATABASE_URL" -v environment=desarrollo -v blob_secret="$BLOB_SIGNING_SECRET" -v baseline_bytes=94297 -f 01_configuracion.sql
--   environment     'desarrollo' | 'produccion'
--   blob_secret     secreto aleatorio de ≥ 32 caracteres; el MISMO valor se carga como secreto BLOB_SIGNING_SECRET del Worker
--   baseline_bytes  bytes ya presentes en el bucket R2 (inventario previo, p. ej. objetos de prueba de conectividad)
insert into visitas.settings (key, value) values
  ('environment', :'environment'),
  ('blob_secret', :'blob_secret'),
  ('r2_baseline_bytes', :'baseline_bytes')
on conflict (key) do update set value = excluded.value;
-- Topes opcionales (valores por defecto: aviso 6 GB, alerta 7 GB, bloqueo 8 GB, 300 000 clase A y 3 000 000 clase B al mes):
-- insert into visitas.settings (key, value) values ('ops_a_monthly_cap', '300000'), ('ops_b_monthly_cap', '3000000') on conflict (key) do update set value = excluded.value;
