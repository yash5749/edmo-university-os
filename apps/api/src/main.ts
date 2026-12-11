import 'reflect-metadata';
import dotenv from 'dotenv';
import { resolve } from 'node:path';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';

dotenv.config({ path: resolve(process.cwd(), '../../.env') });

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  app.enableShutdownHooks();

  app.setGlobalPrefix('api');
  const configuredWebOrigin = process.env.WEB_ORIGIN ?? 'http://localhost:3000';
  const webOrigin = configuredWebOrigin.includes('://')
    ? configuredWebOrigin
    : 'https://' + configuredWebOrigin;
  app.enableCors({
    origin: webOrigin,
    credentials: true,
  });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  const port = Number(process.env.PORT ?? process.env.API_PORT ?? 4000);
  await app.listen(port, '0.0.0.0');
  console.info('EDMO API listening on http://localhost:' + port + '/api');
}

void bootstrap();
