-- Caché de especificaciones analizadas por hash SHA-256 (deduplicación) y progreso/auditoría por obra.
create table if not exists eett_cache (
  sha256 text primary key,
  paginas jsonb not null,
  ficha jsonb not null,
  descartes jsonb not null default '[]',
  analisis jsonb not null,
  creada timestamptz not null default now()
);

alter table obras
  add column if not exists documento_sha256 text,
  add column if not exists lectura_progreso jsonb,
  add column if not exists analisis jsonb;

create index if not exists idx_obras_documento_sha256 on obras (documento_sha256) where documento_sha256 is not null;
