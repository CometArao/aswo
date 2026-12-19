-- Cuándo confirmó ASWO que recibió la orden. Vacío = no se sabe: se puede reenviar sin duplicarla.
alter table compras add column enviada timestamptz;
