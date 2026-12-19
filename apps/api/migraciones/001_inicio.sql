create table empresas (
  id uuid primary key,
  nombre text not null,
  creada timestamptz not null default now()
);

create table usuarios (
  id uuid primary key,
  empresa_id uuid not null references empresas (id) on delete cascade,
  nombre text not null,
  correo text not null unique check (correo = lower(correo)),
  clave_hash text not null,
  rol text not null check (rol in ('dueno', 'miembro')),
  creado timestamptz not null default now()
);
create index usuarios_empresa on usuarios (empresa_id);

-- Solo se guarda el hash del token: con la base no se puede entrar a una cuenta.
create table sesiones (
  token_hash text primary key,
  usuario_id uuid not null references usuarios (id) on delete cascade,
  vence timestamptz not null
);
create index sesiones_usuario on sesiones (usuario_id);

create table invitaciones (
  token_hash text primary key,
  empresa_id uuid not null references empresas (id) on delete cascade,
  correo text not null check (correo = lower(correo)),
  vence timestamptz not null
);
create index invitaciones_empresa on invitaciones (empresa_id);

create table obras (
  id uuid primary key,
  empresa_id uuid not null references empresas (id) on delete cascade,
  creada_por uuid references usuarios (id) on delete set null,
  nombre text not null,
  estado text not null check (estado in ('leyendo', 'lista', 'error')),
  error text,
  paginas jsonb not null,
  ficha jsonb not null,
  descartes jsonb not null,
  turnos jsonb not null,
  propuestas jsonb not null,
  creada timestamptz not null default now()
);
create index obras_empresa on obras (empresa_id, creada desc);

-- Sin políticas: en Supabase nadie lee estas tablas con la clave pública.
alter table empresas enable row level security;
alter table usuarios enable row level security;
alter table sesiones enable row level security;
alter table invitaciones enable row level security;
alter table obras enable row level security;
