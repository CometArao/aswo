import { useEffect, useId, useState } from 'react';

/** Las cuatro partes del logo ASWO 2027, sin cambios: así cada una se mueve por su cuenta. */
const CASCO =
  'M375.794,190.319c-1.256,-6.129 -17.695,-77.397 -25.358,-103.985c-1.571,-5.453 0.995,-4.759 6.146,-6.922c104.866,-44.043 232.545,-31.334 305.202,1.672c6.056,2.751 1.877,4.634 0.018,10.947c-17.275,58.68 -48.839,214.571 -48.661,221.11c0.053,1.959 5.109,4.642 16.78,-17.85c24.481,-47.18 23.251,-47.615 81.552,-175.617c1.732,-3.802 5.613,-1.1 18.635,6.234c153.112,86.232 171.268,221.896 173.091,230.689c1.172,5.651 41.048,7.897 64.628,45.611c13.049,20.871 15.145,66.467 14.84,69.806c-0.319,3.496 -2.304,2.248 -43.837,2.022c-11.519,-0.062 -906.165,-0.138 -907.139,-0.162c-2.742,-0.068 -1.711,-13.052 -1.62,-14.191c5.474,-68.907 34.682,-85.957 75.349,-100.133c8.109,-2.827 1.409,-7.439 17.657,-52.12c7.061,-19.417 45.806,-125.96 175.077,-189.865c5.263,-2.602 2.04,3.79 68.5,144.368c25.764,54.497 32.689,56.068 33.374,51.225c0.608,-4.298 -18.489,-96.014 -24.234,-122.839Z';
const ENGRANAJE =
  'M246.673,813.899c0.467,-1.932 0.183,-1.813 0.626,-3.642c1.168,-4.83 1.362,-4.661 2.552,-9.499c0.483,-1.962 -0.042,-2.175 -18.096,-17.622c-16.406,-14.037 -41.692,-41.847 -43.901,-44.054c-2.236,-2.234 -3.374,-3.371 -38.039,10.68c-3.986,1.616 -45.976,18.636 -50.133,19.428c-3.781,0.72 -49.589,-86.976 -52.562,-94.22c-4.351,-10.601 -11.3,-25.228 -12.332,-27.399c-4.099,-8.628 1.3,-7.656 9.449,-12.69c32.138,-19.852 32.103,-19.678 64.15,-39.852c7.247,-4.562 10.106,-4.188 8.044,-12.456c-0.951,-3.813 -7.419,-29.755 -9.161,-48.261c-0.864,-9.178 -4.498,-13.704 4.743,-13.675c114.88,0.367 114.823,-0.813 124.771,0.013c5.59,0.464 3.122,40.39 38.282,96.119c75.725,120.024 238.443,164.964 363.159,93.1c121.794,-70.181 132.961,-187.626 133.703,-188.516c1.277,-1.533 132.999,-0.523 133.004,-0.521c3.556,1.318 -9.714,61.092 -10.88,66.342c-0.893,4.021 78.389,50.023 83.386,54.081c3.842,3.12 -41.452,89.158 -49.512,102.143c-14.726,23.723 -14.181,26.591 -18.262,24.964c-35.119,-14.007 -34.982,-14.276 -38.094,-15.329c-24.235,-8.202 -44.727,-18.037 -47.587,-15.135c-4.47,4.537 -3.915,4.821 -13.475,14.888c-30.51,32.129 -32.496,29.827 -48.067,45.456c-3.162,3.174 22.493,90.21 23.517,97.01c1.373,9.12 -130.03,71.718 -135.874,65.744c-1.981,-2.025 -54.811,-83.406 -55.732,-84.922c-3.865,-6.365 -5.361,-4.744 -12.629,-3.13c-7.561,1.678 -53.326,11.836 -96.462,8.176c-50.897,-4.318 -50.275,-7.912 -64.246,-9.592c-2.465,-0.296 -45.682,69.161 -59.88,89.579c-1.824,2.623 -48.494,-16.557 -57.148,-20.738c-6.362,-3.073 -66.749,-32.243 -77.405,-42.511c-2.587,-2.492 7.86,-34.557 20.091,-83.956Z';
const CARA =
  'M286.523,526.817c-0.103,-0.487 -1.289,-6.12 0.365,-6.213c9.288,-0.524 32.978,-0.077 35.845,-0.023c4.918,0.093 4.567,8.556 7.398,16.621c49.792,141.85 241.05,166.743 327.588,45.92c28.153,-39.306 24.309,-62.481 30.709,-62.519c35.837,-0.213 37.976,-0.634 37.435,2.317c-8.402,45.887 -34.309,80.349 -38.863,86.408c-121.112,161.112 -364.658,91.453 -400.477,-82.51Z';
const OJO =
  'M519.9,560.674c0.15,-0.586 8.225,-34.55 10.709,-42.433c0.608,-1.929 67.244,-1.926 67.957,0.04c9.951,27.434 -30.748,63.074 -75.462,55.422c-8.46,-1.448 -5.344,-4.843 -3.203,-13.029Z';

export type Animo = 'quieta' | 'saluda' | 'piensa' | 'habla';

/** La mascota del agente: el logo de ASWO. Azul sobre fondo claro y gris claro sobre fondo oscuro, como los originales. */
export function Mascota({
  animo = 'quieta',
  clara = false,
  className = 'h-9 w-9',
}: {
  /** null = sin movimiento, para los mensajes anteriores. */
  animo?: Animo | null;
  clara?: boolean;
  className?: string;
}) {
  const recorte = useId();
  return (
    <svg
      viewBox="0 0 1013 1013"
      fill={clara ? '#dedee3' : '#152545'}
      className={`mascota shrink-0 overflow-visible ${animo ? `mascota-${animo}` : ''} ${className}`}
      aria-hidden
    >
      <clipPath id={recorte}>
        <rect x="0" y="520" width="1013" height="493" />
      </clipPath>
      {/* El engranaje del logo es medio: con su otra mitad escondida tras el casco puede dar la vuelta entera. */}
      <g clipPath={`url(#${recorte})`}>
        <g className="mascota-engranaje">
          <path d={ENGRANAJE} />
          {animo === 'piensa' ? <path d={ENGRANAJE} style={{ transform: 'rotate(180deg)' }} /> : null}
        </g>
      </g>
      <path className="mascota-cara" d={CARA} />
      <g className="mascota-mirada">
        <path className="mascota-ojo" d={OJO} />
      </g>
      <path className="mascota-casco" d={CASCO} />
    </svg>
  );
}

/** Cuánto demora en decir un texto: se alcanza a ver, pero no hace esperar. */
const duracion = (texto: string) => Math.min(2_200, 400 + texto.length * 14);

/** true mientras dice el texto. null = no tiene nada nuevo que decir. */
export function useHabla(texto: string | null): boolean {
  const [dicho, setDicho] = useState<string | null>(null);
  useEffect(() => {
    if (texto === null) return;
    const t = setTimeout(() => setDicho(texto), duracion(texto));
    return () => clearTimeout(t);
  }, [texto]);
  return texto !== null && dicho !== texto;
}

/** El texto aparece a medida que la mascota lo dice. Ocupa su lugar desde el principio: nada salta. */
export function TextoHablado({ texto }: { texto: string }) {
  const [inicio] = useState(() => performance.now());
  const [letras, setLetras] = useState(() =>
    window.matchMedia('(prefers-reduced-motion: reduce)').matches ? texto.length : 0,
  );
  const termino = letras >= texto.length;
  useEffect(() => {
    if (termino) return;
    const t = setInterval(
      () => setLetras(Math.ceil((texto.length * (performance.now() - inicio)) / duracion(texto))),
      40,
    );
    return () => clearInterval(t);
  }, [texto, termino, inicio]);
  if (termino) return texto;
  return (
    <>
      {/* Los lectores de pantalla reciben la frase completa, una sola vez. */}
      <span className="sr-only">{texto}</span>
      <span aria-hidden>
        {texto.slice(0, letras)}
        <span className="invisible">{texto.slice(letras)}</span>
      </span>
    </>
  );
}
