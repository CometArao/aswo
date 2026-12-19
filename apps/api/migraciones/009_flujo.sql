-- Datos con que el proveedor cotiza y factura.
alter table empresas add column rut text, add column giro text, add column direccion text;

-- Entrega y forma de pago que se van completando en la conversación.
alter table obras add column pedido jsonb not null default '{}';

alter table cotizaciones add column pago text, add column tipo text;

-- Después de la orden: pagos que informó la persona y recepción de la entrega.
alter table compras add column pagos jsonb not null default '[]', add column recibida jsonb;
