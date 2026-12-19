-- Precios públicos de referencia. No son cotizaciones.
create table productos (
  id bigint generated always as identity primary key,
  tienda text not null check (tienda in ('imperial', 'construmart', 'sodimac', 'easy')),
  sku text not null,
  nombre text not null,
  marca text,
  categoria text,
  unidad text not null default 'unidad',
  -- Con IVA, como se publica. null = la tienda no lo informa.
  precio integer check (precio > 0),
  precio_al date not null,
  url text,
  imagen text,
  -- Mismo producto en varias tiendas.
  grupo text,
  -- Texto sin tildes ni mayúsculas, para buscar.
  busqueda text not null,
  vector tsvector generated always as (to_tsvector('simple'::regconfig, busqueda)) stored,
  unique (tienda, sku)
);
create index productos_vector on productos using gin (vector);
create index productos_grupo on productos (grupo) where grupo is not null;

alter table productos enable row level security;
