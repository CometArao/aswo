/** AAAA-MM-DD, con el día de Chile. */
export const hoyEnChile = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santiago' });
