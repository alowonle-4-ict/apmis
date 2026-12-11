import "reflect-metadata";
import { ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ExpressAdapter } from "@nestjs/platform-express";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import type { NextFunction, Request, Response } from "express";
import { AppModule } from "./app.module";

export async function createApp() {
  const production = process.env.NODE_ENV === "production";
  const jwtSecret = process.env.JWT_ACCESS_SECRET;
  const setupSecret = process.env.APMIS_BOOTSTRAP_SECRET;
  const webOrigin = process.env.WEB_APP_ORIGIN ?? (production ? "" : "http://localhost:3000");
  if (!jwtSecret || Buffer.byteLength(jwtSecret) < 32 || /^(replace|change|example)/i.test(jwtSecret)) throw new Error("Set a unique JWT_ACCESS_SECRET of at least 32 bytes before starting APMIS.");
  if (setupSecret && (Buffer.byteLength(setupSecret) < 32 || /^(replace|change|example)/i.test(setupSecret))) throw new Error("APMIS_BOOTSTRAP_SECRET must be a unique secret of at least 32 bytes.");
  if (!webOrigin) throw new Error("WEB_APP_ORIGIN must be set in production.");
  const parsedOrigin = new URL(webOrigin);
  if (!["http:", "https:"].includes(parsedOrigin.protocol) || parsedOrigin.origin !== webOrigin) throw new Error("WEB_APP_ORIGIN must be a valid origin without a trailing path.");
  const proxySecret = process.env.API_PROXY_SECRET?.trim();
  if (proxySecret && (Buffer.byteLength(proxySecret) < 32 || /^(replace|change|example)/i.test(proxySecret))) throw new Error("API_PROXY_SECRET must be a unique secret of at least 32 bytes.");
  if (!/^\d+[smh]$/.test(process.env.JWT_ACCESS_TTL ?? "15m")) throw new Error("JWT_ACCESS_TTL must use seconds, minutes or hours.");
  const refreshDays = Number(process.env.REFRESH_TOKEN_TTL_DAYS ?? "14");
  if (!Number.isInteger(refreshDays) || refreshDays < 1 || refreshDays > 90) throw new Error("REFRESH_TOKEN_TTL_DAYS must be between 1 and 90.");

  const app = await NestFactory.create(AppModule, new ExpressAdapter(), { bodyParser: true, rawBody: true });
  app.setGlobalPrefix("api/v1");
  app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
  app.use(cookieParser());
  app.use((request: Request, response: Response, next: NextFunction) => {
    const origin = request.get("origin");
    if (origin && origin !== webOrigin) return response.status(403).json({ statusCode: 403, message: "Origin is not allowed." });
    return next();
  });
  app.enableCors({ origin: webOrigin, credentials: true, methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"] });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true, transformOptions: { enableImplicitConversion: false } }));
  const swaggerConfig = new DocumentBuilder().setTitle("APMIS API").setDescription("Versioned REST API for APMIS").setVersion("1.0").addCookieAuth("apmis_access").build();
  SwaggerModule.setup("api/docs", app, SwaggerModule.createDocument(app, swaggerConfig));
  return app;
}

async function bootstrap() {
  const app = await createApp();
  await app.listen(Number(process.env.PORT ?? 4000), "0.0.0.0");
}

if (require.main === module) void bootstrap();
