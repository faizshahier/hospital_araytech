import { Global, Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { AuthContextService } from "./auth-context.service";
import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";
import { JwtAuthGuard, PermissionsGuard } from "./guards";
import { PasswordService } from "./password.service";
import { SessionService } from "./session.service";

@Global()
@Module({
  imports: [JwtModule.register({})],
  controllers: [AuthController],
  providers: [AuthService, AuthContextService, PasswordService, SessionService, JwtAuthGuard, PermissionsGuard],
  exports: [AuthContextService, PasswordService, SessionService, JwtAuthGuard, PermissionsGuard],
})
export class AuthModule {}
