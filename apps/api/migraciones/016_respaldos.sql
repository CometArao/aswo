-- La segunda mejor oferta al momento de comprar, por si el proveedor no cumple.
alter table compras add column respaldo jsonb;
-- La cuenta que informó el proveedor la primera vez, para avisar si después cambia.
alter table compras add column cuenta jsonb;
