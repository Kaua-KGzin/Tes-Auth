import { Injectable } from "@nestjs/common";
import {
  IdentityStatus,
  PasswordResetToken,
  Prisma,
  RefreshSession,
  User,
  UserRole,
  Wallet,
  WalletTransaction,
  WalletTransactionStatus,
  WalletTransactionType,
} from "@prisma/client";

import { PrismaService } from "../../infra/prisma/prisma.service";

type UserWithWallet = User & { wallet: Wallet | null };

@Injectable()
export class AuthRepository {
  constructor(private readonly prisma: PrismaService) {}

  findUserByEmail(email: string): Promise<UserWithWallet | null> {
    return this.prisma.user.findUnique({
      where: { email: email.toLowerCase() },
      include: { wallet: true },
    });
  }

  findUserById(userId: string): Promise<UserWithWallet | null> {
    return this.prisma.user.findUnique({
      where: { id: userId },
      include: { wallet: true },
    });
  }

  findActiveUserById(userId: string): Promise<User | null> {
    return this.prisma.user.findFirst({
      where: {
        id: userId,
        isActive: true,
      },
    });
  }

  createUserWithWallet(params: {
    email: string;
    fullName: string;
    passwordHash: string;
  }): Promise<UserWithWallet> {
    return this.prisma.user.create({
      data: {
        email: params.email.toLowerCase(),
        fullName: params.fullName,
        passwordHash: params.passwordHash,
        wallet: {
          create: {
            availableBalance: 0,
            lockedBalance: 0,
          },
        },
      },
      include: {
        wallet: true,
      },
    });
  }

  createWalletTransaction(params: {
    walletId: string;
    amount: Prisma.Decimal | number;
    type: WalletTransactionType;
    status?: WalletTransactionStatus;
    reference?: string;
    metadata?: Prisma.InputJsonValue;
  }): Promise<WalletTransaction> {
    return this.prisma.walletTransaction.create({
      data: {
        walletId: params.walletId,
        amount: params.amount,
        type: params.type,
        status: params.status ?? WalletTransactionStatus.SUCCESS,
        reference: params.reference,
        metadata: params.metadata,
      },
    });
  }

  touchLastLogin(userId: string): Promise<User> {
    return this.prisma.user.update({
      where: { id: userId },
      data: { lastLoginAt: new Date() },
    });
  }

  createRefreshSession(params: {
    userId: string;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<RefreshSession> {
    return this.prisma.refreshSession.create({
      data: {
        userId: params.userId,
        tokenHash: params.tokenHash,
        expiresAt: params.expiresAt,
      },
    });
  }

  findRefreshSessionByHash(tokenHash: string): Promise<RefreshSession | null> {
    return this.prisma.refreshSession.findUnique({
      where: { tokenHash },
    });
  }

  revokeRefreshSession(sessionId: string): Promise<RefreshSession> {
    return this.prisma.refreshSession.update({
      where: { id: sessionId },
      data: { revokedAt: new Date() },
    });
  }

  updateRefreshSessionTokenHash(params: {
    sessionId: string;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<RefreshSession> {
    return this.prisma.refreshSession.update({
      where: { id: params.sessionId },
      data: {
        tokenHash: params.tokenHash,
        expiresAt: params.expiresAt,
      },
    });
  }

  revokeAllRefreshSessions(userId: string): Promise<Prisma.BatchPayload> {
    return this.prisma.refreshSession.updateMany({
      where: {
        userId,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
      },
    });
  }

  createPasswordResetToken(params: {
    userId: string;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<PasswordResetToken> {
    return this.prisma.passwordResetToken.create({
      data: {
        userId: params.userId,
        tokenHash: params.tokenHash,
        expiresAt: params.expiresAt,
      },
    });
  }

  revokeActivePasswordResetTokens(userId: string): Promise<Prisma.BatchPayload> {
    return this.prisma.passwordResetToken.updateMany({
      where: {
        userId,
        usedAt: null,
      },
      data: {
        usedAt: new Date(),
      },
    });
  }

  findValidPasswordResetByHash(tokenHash: string): Promise<PasswordResetToken | null> {
    return this.prisma.passwordResetToken.findFirst({
      where: {
        tokenHash,
        usedAt: null,
        expiresAt: {
          gt: new Date(),
        },
      },
      orderBy: {
        createdAt: "desc",
      },
    });
  }

  markPasswordResetAsUsed(resetId: string): Promise<PasswordResetToken> {
    return this.prisma.passwordResetToken.update({
      where: { id: resetId },
      data: { usedAt: new Date() },
    });
  }

  updatePassword(userId: string, passwordHash: string): Promise<User> {
    return this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash },
    });
  }

  findAccessIdentityById(userId: string): Promise<{
    id: string;
    email: string;
    role: UserRole;
    isActive: boolean;
    identityStatus: IdentityStatus;
  } | null> {
    return this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        role: true,
        isActive: true,
        identityStatus: true,
      },
    });
  }
}
