import { Body, Controller, Get, Post, Req, Res, UnauthorizedException } from '@nestjs/common';
import { AuthService, STAFF_SESSION_COOKIE, STAFF_SESSION_DURATION_MS } from './auth.service.js';
import { StaffLoginDto, SelectMembershipDto } from './auth.dto.js';
interface RequestLike { headers: { cookie?: string; 'user-agent'?: string }; }
interface CookieResponse {
  cookie(name: string, value: string, options: Record<string, unknown>): void;
  clearCookie(name: string, options: Record<string, unknown>): void;
}
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}
  private token(request: RequestLike): string {
    const token = this.auth.readSessionToken(request.headers.cookie);
    if (!token) throw new UnauthorizedException('Sign in to continue.');
    return token;
  }
  @Post('login')
  async login(@Body() body: StaffLoginDto, @Req() request: RequestLike, @Res({ passthrough: true }) response: CookieResponse) {
    const result = await this.auth.login(body.email, body.password, request.headers['user-agent']);
    response.cookie(STAFF_SESSION_COOKIE, result.token, {
      httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict', path: '/api',
      maxAge: STAFF_SESSION_DURATION_MS,
    });
    const { token: _token, ...safeResult } = result;
    return safeResult;
  }
  @Get('session') session(@Req() request: RequestLike) { return this.auth.sessionInfo(this.token(request)); }
  @Get('memberships') memberships(@Req() request: RequestLike) { return this.auth.sessionInfo(this.token(request)).then((s) => s.memberships); }
  @Post('membership') selectMembership(@Req() request: RequestLike, @Body() body: SelectMembershipDto) {
    return this.auth.selectMembership(this.token(request), body.membershipId);
  }
  @Post('logout')
  async logout(@Req() request: RequestLike, @Res({ passthrough: true }) response: CookieResponse) {
    await this.auth.logout(this.auth.readSessionToken(request.headers.cookie));
    response.clearCookie(STAFF_SESSION_COOKIE, {
      httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict', path: '/api',
    });
    return { signedOut: true };
  }
}
