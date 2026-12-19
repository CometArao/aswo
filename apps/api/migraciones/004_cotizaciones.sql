create table cotizaciones (
  id uuid primary key,
  empresa_id uuid not null references empresas (id) on delete cascade,
  obra_id uuid not null references obras (id) on delete cascade,
  -- Solicitud en ASWO. Se conoce cuando ASWO la acepta.
  aswo_id uuid,
  estado text not null check (estado in ('enviando', 'enviada', 'error')),
  error text,
  creada timestamptz not null default now(),
  creada_por text not null,
  items jsonb not null,
  proveedores jsonb not null,
  check (estado <> 'enviada' or aswo_id is not null)
);
create index cotizaciones_obra on cotizaciones (obra_id, creada desc);
create index cotizaciones_empresa on cotizaciones (empresa_id);
alter table cotizaciones enable row level security;
