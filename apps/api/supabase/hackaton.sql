-- Prepara la base de ASWO (develop) para la hackatón. Se ejecuta una vez en el SQL Editor de Supabase.
-- Todo lo de la hackatón vive en el esquema "hackaton", aparte de las tablas de ASWO, que no se modifican.
-- El usuario "hackaton_app" solo puede tocar ese esquema.
--
-- Para borrar todo lo de la hackatón:
--   drop schema hackaton cascade; drop role hackaton_app;

do $$
declare
  -- Escribe aquí una clave larga, solo con letras y números. No la guardes en el repositorio.
  clave text := '';
begin
  if clave !~ '^[A-Za-z0-9]{20,}$' then
    raise exception 'Escribe una clave de 20 o más letras y números.';
  end if;
  if not exists (select 1 from pg_roles where rolname = 'hackaton_app') then
    create role hackaton_app login noinherit;
  end if;
  execute format('alter role hackaton_app password %L', clave);
  execute format('grant hackaton_app to %I', current_user);
end $$;

create schema if not exists hackaton authorization hackaton_app;
comment on schema hackaton is
  'Hackatón CChC 2026. Solo alimenta cotizaciones complejas y especificaciones técnicas. No es parte de ASWO.';
