import { randomUUID } from "node:crypto";
import { Module } from "@nestjs/common";
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR, APP_PIPE } from "@nestjs/core";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import { ThrottlerStorageRedisService } from "@nest-lab/throttler-storage-redis";
import type { Request } from "express";
import type Redis from "ioredis";
import { ClsModule } from "nestjs-cls";
import { LoggerModule } from "nestjs-pino";
import { ZodValidationPipe } from "nestjs-zod";
import { negotiateLocale } from "@arya-hms/shared";
import { env } from "./config/env";
import { AllExceptionsFilter } from "./common/http-exception.filter";
import { ResponseEnvelopeInterceptor } from "./common/response.interceptor";
import type { AppClsStore } from "./context/cls";
import { AppointmentsModule } from "./appointments/appointments.module";
import { MedicalModule } from "./medical/medical.module";
import { MedicalRevisionModule } from "./medical/medical-revision.service";
import { BillingModule } from "./billing/billing.module";
import { CatalogModule } from "./catalog/catalog.module";
import { DoctorsModule } from "./doctors/doctors.module";
import { ReportsModule } from "./reports/reports.module";
import { NotificationsModule } from "./notifications/notifications.module";
import { SettingsModule } from "./settings/settings.module";
import { AuditInterceptor } from "./audit/audit.interceptor";
import { AuditModule } from "./audit/audit.module";
import { AuthModule } from "./auth/auth.module";
import { CmsModule } from "./cms/cms.module";
import { CryptoModule } from "./common/crypto.service";
import { JwtAuthGuard, PermissionsGuard } from "./auth/guards";
import { HealthModule } from "./health/health.module";
import { PrismaModule } from "./prisma/prisma.module";
import { PublicModule } from "./public/public.module";
import { REDIS, RedisModule } from "./redis/redis.module";
import { PatientsModule } from "./patients/patients.module";
import { RolesModule } from "./roles/roles.module";
import { StorageModule } from "./storage/storage.module";
import { UsersModule } from "./users/users.module";

@Module({
  imports: [
    LoggerModule.forRoot({
      pinoHttp: {
        level: env.LOG_LEVEL,
        genReqId: (req) => (req.headers["x-request-id"] as string | undefined) ?? randomUUID(),
        // Structured logs without secrets or medical data: no bodies, no cookies, no auth headers.
        redact: {
          paths: ["req.headers.cookie", "req.headers.authorization", 'res.headers["set-cookie"]'],
          remove: true,
        },
        serializers: {
          req: (req: { id: string; method: string; url: string }) => ({ id: req.id, method: req.method, url: req.url }),
          res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
        },
        transport: env.NODE_ENV === "development" ? { target: "pino-pretty", options: { singleLine: true } } : undefined,
      },
    }),
    ClsModule.forRoot({
      global: true,
      middleware: {
        mount: true,
        setup: (cls, req: Request) => {
          const store = cls as unknown as { set: <K extends keyof AppClsStore>(k: K, v: AppClsStore[K]) => void };
          store.set("locale", negotiateLocale(req.headers["accept-language"]));
          store.set("ip", req.ip);
          store.set("userAgent", req.headers["user-agent"]);
        },
      },
    }),
    ThrottlerModule.forRootAsync({
      imports: [RedisModule],
      inject: [REDIS],
      useFactory: (redis: Redis) => ({
        throttlers: [{ name: "default", ttl: 60_000, limit: env.RATE_LIMIT_PER_MINUTE }],
        storage: new ThrottlerStorageRedisService(redis),
      }),
    }),
    RedisModule,
    PrismaModule,
    AuditModule,
    AuthModule,
    UsersModule,
    RolesModule,
    PublicModule,
    StorageModule,
    CmsModule,
    CryptoModule,
    MedicalRevisionModule,
    PatientsModule,
    AppointmentsModule,
    DoctorsModule,
    CatalogModule,
    MedicalModule,
    BillingModule,
    ReportsModule,
    NotificationsModule,
    SettingsModule,
    HealthModule,
  ],
  providers: [
    // Order matters: rate limit first, then authentication, then permissions.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useExisting: JwtAuthGuard },
    { provide: APP_GUARD, useExisting: PermissionsGuard },
    { provide: APP_PIPE, useClass: ZodValidationPipe },
    { provide: APP_INTERCEPTOR, useClass: ResponseEnvelopeInterceptor },
    // Inside the envelope, so it sees the handler's own result (with its id).
    { provide: APP_INTERCEPTOR, useClass: AuditInterceptor },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule {}
