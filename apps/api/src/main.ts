import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.ts';
import { ErroresFilter } from './errores.filter.ts';

const app = await NestFactory.create(AppModule);
app.useGlobalFilters(new ErroresFilter());
// Todavía no hay inicio de sesión: solo se atiende a este computador.
await app.listen(Number(process.env.PORT) || 3001, '127.0.0.1');
