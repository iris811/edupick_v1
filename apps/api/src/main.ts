import { HttpAdapterHost, NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { initSentry } from './monitoring/sentry';
import { ErrorStoreService } from './monitoring/error-store.service';
import { AllExceptionsFilter } from './monitoring/all-exceptions.filter';
import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';

async function bootstrap() {
  const sentry = initSentry();
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  // Railway 같은 프록시 뒤에서 실제 사용자 IP로 호출 제한을 걸기 위해
  app.set('trust proxy', 1);
  app.useGlobalFilters(new AllExceptionsFilter(app.get(HttpAdapterHost).httpAdapter, app.get(ErrorStoreService)));
  const configService = app.get(ConfigService);

  // Global prefix
  app.setGlobalPrefix('v1');

  // CORS
  app.enableCors({
    origin: true,
    credentials: true,
    // 엑셀 내려받기에서 웹이 파일 이름을 읽을 수 있게
    exposedHeaders: ['Content-Disposition'],
  });

  // Global validation pipe
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: {
        enableImplicitConversion: true,
      },
    }),
  );

  // Swagger
  const swaggerConfig = new DocumentBuilder()
    .setTitle('EduPick API')
    .setDescription('EduPick - 전 생애주기 레슨 플랫폼 API')
    .setVersion('1.0')
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, document);

  const port = configService.get<number>('PORT', 4000);
  await app.listen(port);

  console.log(`EduPick API is running on http://localhost:${port}`);
  console.log(`Swagger docs: http://localhost:${port}/api/docs`);
  console.log(sentry ? 'Sentry: 켜짐' : 'Sentry: 꺼짐 (SENTRY_DSN 없음)');
}

bootstrap();
