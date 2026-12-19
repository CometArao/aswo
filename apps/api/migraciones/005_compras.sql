alter table cotizaciones add column direccion text, add column fecha date;

create table compras (
  id uuid primary key,
  cotizacion_id uuid not null references cotizaciones (id) on delete cascade,
  -- Copia de la oferta aprobada: no cambia aunque el proveedor la modifique.
  oferta jsonb not null,
  items jsonb not null,
  aprobada_por text not null,
  fecha timestamptz not null default now(),
  anulada_por text,
  anulada timestamptz
);
-- Una sola compra vigente por cotización. Las anuladas quedan como registro.
create unique index compras_vigente on compras (cotizacion_id) where anulada is null;
create index compras_cotizacion on compras (cotizacion_id);
alter table compras enable row level security;
