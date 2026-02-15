import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import { UserRole, WalletTransactionType } from "@prisma/client";
import * as bcrypt from "bcryptjs";

import { durationToMs } from "../../common/utils/duration.util";
import { generateRandomToken, hashToken } from "../../common/utils/token.util";

import { AuthRepository } from "./auth.repository";
import { ForgotPasswordDto } from "./dto/forgot-password.dto";
import { LoginDto } from "./dto/login.dto";
import { LogoutDto } from "./dto/logout.dto";
import { RefreshTokenDto } from "./dto/refresh-token.dto";
import { RegisterDto } from "./dto/register.dto";
import { ResetPasswordDto } from "./dto/reset-password.dto";
import type { AuthTokens } from "./types/auth-tokens.type";

type AccessPayload = {
  sub: string;
  email: string;
  role: UserRole;
};

type RefreshPayload = {
  sub: string;
  sessionId: string;
  type: "refresh";
};

@Injectable()
export class AuthService {
  constructor(
    private readonly authRepository: AuthRepository,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  async register(dto: RegisterDto) {
    const existing = await this.authRepository.findUserByEmail(dto.email);
    if (existing) {
      throw new BadRequestException("Email already in use");
    }

    const rounds = Number(this.configService.get<number>("BCRYPT_ROUNDS", 12));
    const passwordHash = await bcrypt.hash(dto.password, rounds);
    const user = await this.authRepository.createUserWithWallet({
      email: dto.email,
      fullName: dto.fullName,
      passwordHash,
    });

    if (!user.wallet) {
      throw new BadRequestException("Wallet setup failed");
    }

    await this.authRepository.createWalletTransaction({
      walletId: user.wallet.id,
      amount: 0,
      type: WalletTransactionType.ADJUSTMENT,
      reference: "INITIAL_WALLET_SETUP",
    });

    const tokens = await this.issueTokens({
      userId: user.id,
      email: user.email,
      role: user.role,
    });

    return {
      user: this.toSafeUser(user),
      ...tokens,
    };
  }

  async login(dto: LoginDto) {
    const user = await this.authRepository.findUserByEmail(dto.email);
    if (!user || !user.isActive) {
      throw new UnauthorizedException("Invalid credentials");
    }

    const isPasswordValid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!isPasswordValid) {
      throw new UnauthorizedException("Invalid credentials");
    }

    await this.authRepository.touchLastLogin(user.id);

    const tokens = await this.issueTokens({
      userId: user.id,
      email: user.email,
      role: user.role,
    });

    return {
      user: this.toSafeUser(user),
      ...tokens,
    };
  }

  async refresh(dto: RefreshTokenDto): Promise<AuthTokens> {
    const hashedToken = hashToken(dto.refreshToken);
    const session = await this.authRepository.findRefreshSessionByHash(hashedToken);

    if (!session || session.revokedAt !== null || session.expiresAt <= new Date()) {
      throw new UnauthorizedException("Invalid refresh token");
    }

    const payload = await this.verifyRefreshToken(dto.refreshToken);
    if (payload.sessionId !== session.id || payload.sub !== session.userId) {
      throw new UnauthorizedException("Refresh token mismatch");
    }

    await this.authRepository.revokeRefreshSession(session.id);

    const user = await this.authRepository.findUserById(session.userId);
    if (!user || !user.isActive) {
      throw new UnauthorizedException("User inactive");
    }

    return this.issueTokens({
      userId: user.id,
      email: user.email,
      role: user.role,
    });
  }

  async logout(dto: LogoutDto): Promise<{ success: boolean }> {
    const hashedToken = hashToken(dto.refreshToken);
    const session = await this.authRepository.findRefreshSessionByHash(hashedToken);

    if (session && session.revokedAt === null) {
      await this.authRepository.revokeRefreshSession(session.id);
    }

    return { success: true };
  }

  async forgotPassword(dto: ForgotPasswordDto): Promise<{ resetToken?: string; message: string }> {
    const returnToken = this.configService.get<boolean>("PASSWORD_RESET_RETURN_TOKEN", false);
    const user = await this.authRepository.findUserByEmail(dto.email);
    if (!user) {
      if (returnToken) {
        return {
          message: "If this email exists, reset instructions were generated",
          resetToken: generateRandomToken(),
        };
      }
      return {
        message: "If this email exists, reset instructions were generated",
      };
    }

    const rawToken = generateRandomToken();
    const tokenHash = hashToken(rawToken);
    const ttlMinutes = Number(
      this.configService.get<number>("PASSWORD_RESET_TOKEN_TTL_MINUTES", 30),
    );
    const expiresAt = new Date(Date.now() + ttlMinutes * 60_000);

    await this.authRepository.revokeActivePasswordResetTokens(user.id);
    await this.authRepository.createPasswordResetToken({
      userId: user.id,
      tokenHash,
      expiresAt,
    });

    if (!returnToken) {
      return {
        message: "If this email exists, reset instructions were generated",
      };
    }

    return {
      message: "If this email exists, reset instructions were generated",
      resetToken: rawToken,
    };
  }

  async resetPassword(dto: ResetPasswordDto): Promise<{ success: boolean }> {
    const tokenHash = hashToken(dto.token);
    const reset = await this.authRepository.findValidPasswordResetByHash(tokenHash);

    if (!reset) {
      throw new NotFoundException("Reset token invalid or expired");
    }

    const rounds = Number(this.configService.get<number>("BCRYPT_ROUNDS", 12));
    const passwordHash = await bcrypt.hash(dto.newPassword, rounds);

    await this.authRepository.updatePassword(reset.userId, passwordHash);
    await this.authRepository.revokeActivePasswordResetTokens(reset.userId);
    await this.authRepository.revokeAllRefreshSessions(reset.userId);

    return { success: true };
  }

  private async issueTokens(params: {
    userId: string;
    email: string;
    role: UserRole;
  }): Promise<AuthTokens> {
    const accessPayload: AccessPayload = {
      sub: params.userId,
      email: params.email,
      role: params.role,
    };

    const refreshPlaceholderToken = generateRandomToken();
    const refreshHash = hashToken(refreshPlaceholderToken);
    const refreshExpiresAt = new Date(
      Date.now() + durationToMs(this.configService.get<string>("JWT_REFRESH_TTL", "7d")),
    );

    const session = await this.authRepository.createRefreshSession({
      userId: params.userId,
      tokenHash: refreshHash,
      expiresAt: refreshExpiresAt,
    });

    const refreshPayload: RefreshPayload = {
      sub: params.userId,
      sessionId: session.id,
      type: "refresh",
    };

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(accessPayload, {
        secret: this.configService.getOrThrow<string>("JWT_ACCESS_SECRET"),
        expiresIn: this.configService.get<string>("JWT_ACCESS_TTL", "15m"),
      }),
      this.jwtService.signAsync(refreshPayload, {
        secret: this.configService.getOrThrow<string>("JWT_REFRESH_SECRET"),
        expiresIn: this.configService.get<string>("JWT_REFRESH_TTL", "7d"),
      }),
    ]);

    const finalRefreshHash = hashToken(refreshToken);
    await this.authRepository.updateRefreshSessionTokenHash({
      sessionId: session.id,
      tokenHash: finalRefreshHash,
      expiresAt: refreshExpiresAt,
    });

    return {
      accessToken,
      refreshToken,
    };
  }

  private async verifyRefreshToken(token: string): Promise<RefreshPayload> {
    try {
      const payload = await this.jwtService.verifyAsync<RefreshPayload>(token, {
        secret: this.configService.getOrThrow<string>("JWT_REFRESH_SECRET"),
      });
      if (payload.type !== "refresh") {
        throw new UnauthorizedException("Invalid refresh token type");
      }
      return payload;
    } catch {
      throw new UnauthorizedException("Invalid refresh token");
    }
  }

  private toSafeUser(user: {
    id: string;
    email: string;
    fullName: string;
    role: UserRole;
    identityStatus: string;
    createdAt: Date;
    wallet: { availableBalance: unknown; lockedBalance: unknown } | null;
  }) {
    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      identityStatus: user.identityStatus,
      createdAt: user.createdAt,
      wallet: user.wallet
        ? {
            availableBalance: String(user.wallet.availableBalance),
            lockedBalance: String(user.wallet.lockedBalance),
          }
        : null,
    };
  }
}
