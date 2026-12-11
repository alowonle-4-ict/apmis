import { Body, Controller, Get, Headers, Post, Req, Res, UnauthorizedException, UseGuards } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import type { Request, Response } from "express";
import { AccessTokenGuard } from "./access-token.guard";
import { AuthService } from "./auth.service";
import { BootstrapDto, GoogleLoginDto, LoginDto } from "./dto";

const EPHEMERAL_COOKIE = "apmis_ephemeral";
type CookieRequest = Request & { cookies?: Record<string, string | undefined> };

@ApiTags("authentication")
@Controller("auth")
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post("bootstrap")
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @ApiOperation({ summary: "Create the first platform and institution administrator" })
  async bootstrap(@Body() dto: BootstrapDto, @Headers("x-setup-secret") secret: string) {
    return this.auth.bootstrap(dto, secret);
  }

  @Post("login")
  @Throttle({ default: { limit: 8, ttl: 60_000 } })
  @ApiOperation({ summary: "Sign in and set secure session cookies" })
  async login(@Body() dto: LoginDto, @Res({ passthrough: true }) response: Response) {
    const result = await this.auth.login(dto);
    this.setCookies(response, this.auth.cookieValues(result), dto.rememberMe !== false);
    return { user: result.user };
  }

  @Get("google/config")
  @ApiOperation({ summary: "Whether Google sign-in is enabled, and the public Google client ID" })
  googleConfig() {
    return this.auth.googleConfig();
  }

  @Post("google")
  @Throttle({ default: { limit: 8, ttl: 60_000 } })
  @ApiOperation({ summary: "Sign in an existing account with a Google access token" })
  async google(@Body() dto: GoogleLoginDto, @Res({ passthrough: true }) response: Response) {
    const result = await this.auth.loginWithGoogle(dto);
    this.setCookies(response, this.auth.cookieValues(result), dto.rememberMe !== false);
    return { user: result.user };
  }

  @Post("refresh")
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: "Rotate the current refresh token" })
  async refresh(@Req() request: CookieRequest, @Res({ passthrough: true }) response: Response) {
    const result = await this.auth.refresh(request.cookies?.apmis_refresh);
    this.setCookies(response, this.auth.cookieValues(result), request.cookies?.[EPHEMERAL_COOKIE] !== "1");
    return { user: result.user };
  }

  @Post("logout")
  @ApiOperation({ summary: "Revoke the current refresh session" })
  async logout(@Req() request: CookieRequest, @Res({ passthrough: true }) response: Response) {
    await this.auth.logout(request.cookies?.apmis_refresh);
    this.clearCookies(response);
    return { success: true };
  }

  @Get("me")
  @UseGuards(AccessTokenGuard)
  @ApiOperation({ summary: "Read the current authenticated user and scoped roles" })
  async me(@Req() request: Request & { user?: { sub: string } }) {
    if (!request.user) throw new UnauthorizedException();
    return this.auth.me(request.user.sub);
  }

  private options(path: string, maxAge?: number) {
    const domain = process.env.COOKIE_DOMAIN?.trim();
    return { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path, ...(domain ? { domain } : {}), ...(maxAge === undefined ? {} : { maxAge }) };
  }

  /** Persistent cookies by default; without "remember me" they last only until the browser closes. */
  private setCookies(response: Response, cookies: Array<{ name: string; value: string; path: string; maxAge: number }>, persistent = true) {
    for (const cookie of cookies) response.cookie(cookie.name, cookie.value, this.options(cookie.path, persistent ? cookie.maxAge : undefined));
    if (persistent) response.clearCookie(EPHEMERAL_COOKIE, this.options("/api/v1/auth"));
    else response.cookie(EPHEMERAL_COOKIE, "1", this.options("/api/v1/auth"));
  }

  private clearCookies(response: Response) {
    for (const cookie of this.auth.clearCookies()) response.clearCookie(cookie.name, this.options(cookie.path));
    response.clearCookie(EPHEMERAL_COOKIE, this.options("/api/v1/auth"));
  }
}
