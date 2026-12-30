import { SkipAudit } from "../audit/audit.interceptor";
import { Body, Controller, Get, HttpCode, Patch, Post, Req, Res } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import type { Request, Response } from "express";
import type { CurrentUser as CurrentUserShape } from "@arya-hms/shared";
import { env } from "../config/env";
import { CurrentUser, Public } from "../common/decorators";
import { AuthContextService } from "./auth-context.service";
import { ChangePasswordDto, LoginDto, UpdatePreferencesDto } from "./auth.dto";
import { AuthService } from "./auth.service";
import { toCurrentUser, type AuthUser, type RequestMeta } from "./auth.types";
import { REFRESH_COOKIE, clearAuthCookies, setAuthCookies } from "./cookies";
import { SessionService } from "./session.service";

const meta = (req: Request): RequestMeta => ({ ip: req.ip, userAgent: req.headers["user-agent"] });
const refreshCookie = (req: Request) => (req.cookies as Record<string, string> | undefined)?.[REFRESH_COOKIE];

@SkipAudit()
@ApiTags("auth")
@Controller("auth")
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionService,
    private readonly authContext: AuthContextService,
  ) {}

  private async currentUserFor(userId: string, sessionId: string): Promise<CurrentUserShape> {
    const user = await this.authContext.load(userId, sessionId);
    if (!user) throw new Error("Session vanished right after it was created");
    return toCurrentUser(user);
  }

  @Public()
  @Throttle({ default: { limit: env.LOGIN_RATE_LIMIT, ttl: 60_000 } })
  @Post("login")
  @HttpCode(200)
  @ApiOperation({ summary: "Sign in. Sets httpOnly access, refresh and session cookies." })
  async login(@Body() body: LoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const tokens = await this.auth.login(body, meta(req));
    setAuthCookies(res, tokens.accessToken, tokens.refreshToken);
    const payload = await this.sessions.verifyAccessToken(tokens.accessToken);
    return this.currentUserFor(payload!.sub, tokens.sessionId);
  }

  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post("refresh")
  @HttpCode(200)
  @ApiOperation({ summary: "Rotate the refresh token (cookie) and issue a new access token." })
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    try {
      const tokens = await this.auth.refresh(refreshCookie(req), meta(req));
      setAuthCookies(res, tokens.accessToken, tokens.refreshToken);
      const payload = await this.sessions.verifyAccessToken(tokens.accessToken);
      return this.currentUserFor(payload!.sub, tokens.sessionId);
    } catch (err) {
      clearAuthCookies(res);
      throw err;
    }
  }

  @Public()
  @Post("logout")
  @HttpCode(200)
  @ApiOperation({ summary: "End this session and clear the auth cookies." })
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(refreshCookie(req), meta(req));
    clearAuthCookies(res);
    return { loggedOut: true };
  }

  @Get("me")
  @ApiOperation({ summary: "The signed-in user with roles and effective permissions." })
  me(@CurrentUser() user: AuthUser): CurrentUserShape {
    return toCurrentUser(user);
  }

  @Patch("me/preferences")
  @ApiOperation({ summary: "Change own language, digit style or theme." })
  async updatePreferences(@CurrentUser() user: AuthUser, @Body() body: UpdatePreferencesDto) {
    await this.auth.updatePreferences(user, body);
    return this.currentUserFor(user.id, user.sessionId);
  }

  @Post("change-password")
  @HttpCode(200)
  @ApiOperation({ summary: "Change own password. Ends all other sessions." })
  async changePassword(
    @CurrentUser() user: AuthUser,
    @Body() body: ChangePasswordDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const tokens = await this.auth.changePassword(user, body, meta(req));
    setAuthCookies(res, tokens.accessToken, tokens.refreshToken);
    return this.currentUserFor(user.id, tokens.sessionId);
  }
}
