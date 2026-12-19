-- La persona cancela una solicitud: deja de estar vigente aquí y en ASWO.
alter table cotizaciones drop constraint if exists cotizaciones_estado_check;
alter table cotizaciones add constraint cotizaciones_estado_check
  check (estado in ('enviando', 'enviada', 'error', 'cancelada'));
alter table cotizaciones add column cancelada jsonb;
