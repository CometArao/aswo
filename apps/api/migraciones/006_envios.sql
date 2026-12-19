-- Una cotización puede venir de una obra o de una lista de materiales suelta.
alter table cotizaciones alter column obra_id drop not null, add column nombre text;
update cotizaciones c set nombre = o.nombre from obras o where o.id = c.obra_id;
alter table cotizaciones alter column nombre set not null;
create index cotizaciones_directas on cotizaciones (empresa_id, creada desc) where obra_id is null;

-- Ferreterías encontradas en fuentes públicas. No son proveedores de ASWO hasta que alguien les cotiza.
create table ferreterias (
  id text primary key,
  nombre text not null,
  comuna text not null,
  direccion text,
  lat double precision not null,
  lon double precision not null,
  correo text,
  telefono text,
  web text
);
create index ferreterias_punto on ferreterias (lat, lon);
alter table ferreterias enable row level security;
