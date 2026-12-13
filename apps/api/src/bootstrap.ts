import type { INestApplication } from "@nestjs/common";
import { DocumentBuilder, SwaggerModule, type OpenAPIObject } from "@nestjs/swagger";
import type { NestExpressApplication } from "@nestjs/platform-express";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import { cleanupOpenApiDoc } from "nestjs-zod";
import { webOrigins } from "./config/env";
import { finishOpenApi } from "./openapi-docs";

export const API_PREFIX = "api/v1";

/** Shared by main.ts and the e2e tests so both run exactly the same HTTP setup. */
export function configureApp(app: NestExpressApplication): void {
  app.setGlobalPrefix(API_PREFIX);
  // Behind the reverse proxy / Next.js rewrite: trust the first hop for req.ip (rate limits, login attempts).
  app.set("trust proxy", 1);
  app.disable("x-powered-by");
  app.use(helmet());
  app.use(cookieParser());
  app.enableCors({
    origin: webOrigins(),
    credentials: true,
    methods: ["GET", "POST", "PATCH", "PUT", "DELETE"],
  });
  app.enableShutdownHooks();
}

export function buildOpenApi(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle("Dockter Clinic API")
    .setDescription(
      "REST API for the website CMS and clinic management system. Responses use { success, data, meta }; " +
        "errors use { success: false, error: { code, message, details } } where message is a translation key.",
    )
    .setVersion("1.0.0")
    .addCookieAuth("dk_access")
    .addBearerAuth()
    .build();
  return finishOpenApi(cleanupOpenApiDoc(SwaggerModule.createDocument(app, config)));
}

export function mountSwagger(app: INestApplication): void {
  SwaggerModule.setup("api/docs", app, () => buildOpenApi(app), { jsonDocumentUrl: "api/docs/openapi.json" });
}
