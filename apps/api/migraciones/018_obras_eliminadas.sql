-- Una compra eliminada por la persona deja de verse, pero sus datos se conservan.
alter table obras add column eliminada timestamptz;
create index obras_vigentes on obras (empresa_id, creada desc) where eliminada is null;
