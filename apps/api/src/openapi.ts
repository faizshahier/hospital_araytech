/**
 * Writes apps/api/openapi.json without starting the HTTP server. Used to generate the typed web client:
 *   pnpm --filter @arya-hms/api build && pnpm --filter @arya-hms/api openapi && pnpm api:client
 */
import "reflect-metadata";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { AppModule } from "./app.module";
import { buildOpenApi, configureApp } from "./bootstrap";

async function main() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { logger: ["error", "warn"] });
  configureApp(app);
  await app.init();
  const file = path.resolve(__dirname, "../openapi.json");
  writeFileSync(file, `${JSON.stringify(buildOpenApi(app), null, 2)}\n`);
  await app.close();
  console.log(`OpenAPI document written to ${file}`);
}

void main();
