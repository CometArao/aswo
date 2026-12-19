-- Cobro abierto en Fintoc, hasta que se confirma y pasa a pagos.
alter table compras add column cobro jsonb;
