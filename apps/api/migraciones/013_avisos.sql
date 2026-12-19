-- Lo que el agente ya avisó de cada cotización, para no repetirlo. null = anterior a los avisos.
alter table cotizaciones add column avisos jsonb;
alter table cotizaciones alter column avisos set default '[]';
