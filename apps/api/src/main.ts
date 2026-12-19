import { existsSync } from 'node:fs';
import { join } from 'node:path';
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { AppModule } from './app.module.ts';

const WEB = join(import.meta.dirname, '../../web/dist');

const app = await NestFactory.create<NestExpressApplication>(AppModule);
app.setGlobalPrefix('api');
// Sin HTTPS local, forzar https dejaría la página en blanco.
app.use(
  helmet({
    contentSecurityPolicy: {
      // Las fotos del catálogo están en los sitios de cada tienda.
      // La voz del agente llega como un archivo armado en la página (blob:). Sin mediaSrc el navegador la bloquea.
      directives: {
        upgradeInsecureRequests: null,
        imgSrc: ["'self'", 'data:', 'https:'],
        mediaSrc: ["'self'", 'blob:', 'data:'],
      },
    },
  }),
);
// Detrás de un proxy, la IP real viene en una cabecera que solo entonces es confiable.
if (process.env.DETRAS_DE_PROXY === 'true') app.set('trust proxy', 1);
app.enableShutdownHooks();

// La web compilada se sirve desde aquí mismo: un solo servicio y la misma dirección.
if (existsSync(WEB)) {
  app.useStaticAssets(WEB);
  app.use((req: { method: string; path: string }, res: { sendFile(ruta: string): void }, seguir: () => void) => {
    const esPagina = ['GET', 'HEAD'].includes(req.method) && !/^\/api(\/|$)/.test(req.path) && !/\.\w+$/.test(req.path);
    if (esPagina) res.sendFile(join(WEB, 'index.html'));
    else seguir();
  });
}

await app.listen(Number(process.env.PORT) || 3001, process.env.HOST || '127.0.0.1');
