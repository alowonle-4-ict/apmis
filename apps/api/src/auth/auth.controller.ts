import { Body, Controller, Get, Headers, Post, Req, Res, UnauthorizedException, UseGuards } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import type { Request, Response } from "express";
import { AccessTokenGuard } from "./access-token.guard";
import { AuthService } from "./auth.service";
import { BootstrapDto, LoginDto } from "./dto";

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
    this.setCookies(response, this.auth.cookieValues(result));
    return { user: result.user };
  }

  @Post("refresh")
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: "Rotate the current refresh token" })
  async refresh(@Req() request: Request & { cookies?: Record<string, string | undefined> }, @Res({ passthrough: true }) response: Response) {
    const result = await this.auth.refresh(request.cookies?.apmis_refresh);
    this.setCookies(response, this.auth.cookieValues(result));
    return { user: result.user };
  }

  @Post("logout")
  @ApiOperation({ summary: "Revoke the current refresh session" })
  async logout(@Req() request: Request & { cookies?: Record<string, string | undefined> }, @Res({ passthrough: true }) response: Response) {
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

  private setCookies(response: Response, cookies: Array<{ name: string; value: string; path: string; maxAge: number }>) {
    for (const cookie of cookies) response.cookie(cookie.name, cookie.value, this.options(cookie.path, cookie.maxAge));
  }

  private clearCookies(response: Response) {
    for (const cookie of this.auth.clearCookies()) response.clearCookie(cookie.name, this.options(cookie.path));
  }
}
