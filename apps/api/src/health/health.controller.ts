import { Controller, Get, Inject } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { SkipThrottle } from "@nestjs/throttler";
import { HealthCheck, HealthCheckService, HealthIndicatorService } from "@nestjs/terminus";
import type Redis from "ioredis";
import { Public } from "../common/decorators";
import { PrismaService } from "../prisma/prisma.service";
import { REDIS } from "../redis/redis.module";

@ApiTags("health")
@Public()
@SkipThrottle()
@Controller("health")
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly indicators: HealthIndicatorService,
    private readonly prisma: PrismaService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  @Get()
  @HealthCheck()
  @ApiOperation({ summary: "Liveness/readiness: database and Redis." })
  check() {
    return this.health.check([
      async () => {
        const indicator = this.indicators.check("database");
        try {
          await this.prisma.base.$queryRaw`SELECT 1`;
          return indicator.up();
        } catch {
          return indicator.down();
        }
      },
      async () => {
        const indicator = this.indicators.check("redis");
        try {
          return (await this.redis.ping()) === "PONG" ? indicator.up() : indicator.down();
        } catch {
          return indicator.down();
        }
      },
    ]);
  }
}
