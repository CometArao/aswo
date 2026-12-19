-- Materiales elegidos para la obra, sin necesidad de especificación ni partidas.
alter table obras add column lista jsonb not null default '[]';
