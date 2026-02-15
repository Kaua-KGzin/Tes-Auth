import { Injectable } from "@nestjs/common";
import { Prisma, Wallet, WalletTransaction, WalletTransactionType } from "@prisma/client";

import { PrismaService } from "../../infra/prisma/prisma.service";

@Injectable()
export class WalletRepository {
  constructor(private readonly prisma: PrismaService) {}

  findByUserId(userId: string): Promise<Wallet | null> {
    return this.prisma.wallet.findUnique({
      where: { userId },
    });
  }

  findById(walletId: string): Promise<Wallet | null> {
    return this.prisma.wallet.findUnique({
      where: { id: walletId },
    });
  }

  listTransactions(params: {
    walletId: string;
    page: number;
    limit: number;
  }): Promise<{ total: number; items: WalletTransaction[] }> {
    const skip = (params.page - 1) * params.limit;

    return this.prisma.$transaction(async (tx) => {
      const [total, items] = await Promise.all([
        tx.walletTransaction.count({
          where: { walletId: params.walletId },
        }),
        tx.walletTransaction.findMany({
          where: { walletId: params.walletId },
          orderBy: { createdAt: "desc" },
          skip,
          take: params.limit,
        }),
      ]);

      return { total, items };
    });
  }

  async deposit(params: {
    walletId: string;
    amount: Prisma.Decimal;
    reference: string;
  }): Promise<Wallet> {
    return this.prisma.$transaction(async (tx) => {
      const wallet = await tx.wallet.update({
        where: { id: params.walletId },
        data: {
          availableBalance: {
            increment: params.amount,
          },
        },
      });

      await tx.walletTransaction.create({
        data: {
          walletId: params.walletId,
          amount: params.amount,
          type: WalletTransactionType.DEPOSIT,
          reference: params.reference,
        },
      });

      return wallet;
    });
  }

  async withdraw(params: {
    walletId: string;
    amount: Prisma.Decimal;
    reference: string;
  }): Promise<Wallet | null> {
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.wallet.updateMany({
        where: {
          id: params.walletId,
          availableBalance: {
            gte: params.amount,
          },
        },
        data: {
          availableBalance: {
            decrement: params.amount,
          },
        },
      });

      if (updated.count === 0) {
        return null;
      }

      await tx.walletTransaction.create({
        data: {
          walletId: params.walletId,
          amount: params.amount.negated(),
          type: WalletTransactionType.WITHDRAWAL,
          reference: params.reference,
        },
      });

      return tx.wallet.findUnique({ where: { id: params.walletId } });
    });
  }

  async lockFunds(params: {
    walletId: string;
    amount: Prisma.Decimal;
    reference: string;
  }): Promise<Wallet | null> {
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.wallet.updateMany({
        where: {
          id: params.walletId,
          availableBalance: {
            gte: params.amount,
          },
        },
        data: {
          availableBalance: { decrement: params.amount },
          lockedBalance: { increment: params.amount },
        },
      });

      if (updated.count === 0) {
        return null;
      }

      await tx.walletTransaction.create({
        data: {
          walletId: params.walletId,
          amount: params.amount.negated(),
          type: WalletTransactionType.BET_LOCK,
          reference: params.reference,
        },
      });

      return tx.wallet.findUnique({ where: { id: params.walletId } });
    });
  }

  async unlockFunds(params: {
    walletId: string;
    amount: Prisma.Decimal;
    reference: string;
  }): Promise<Wallet | null> {
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.wallet.updateMany({
        where: {
          id: params.walletId,
          lockedBalance: {
            gte: params.amount,
          },
        },
        data: {
          availableBalance: { increment: params.amount },
          lockedBalance: { decrement: params.amount },
        },
      });

      if (updated.count === 0) {
        return null;
      }

      await tx.walletTransaction.create({
        data: {
          walletId: params.walletId,
          amount: params.amount,
          type: WalletTransactionType.BET_UNLOCK,
          reference: params.reference,
        },
      });

      return tx.wallet.findUnique({ where: { id: params.walletId } });
    });
  }

  async settleFromLockedBalance(params: {
    walletId: string;
    stake: Prisma.Decimal;
    payout: Prisma.Decimal;
    reference: string;
  }): Promise<Wallet | null> {
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.wallet.updateMany({
        where: {
          id: params.walletId,
          lockedBalance: {
            gte: params.stake,
          },
        },
        data: {
          lockedBalance: { decrement: params.stake },
          availableBalance: { increment: params.payout },
        },
      });

      if (updated.count === 0) {
        return null;
      }

      await tx.walletTransaction.create({
        data: {
          walletId: params.walletId,
          amount: params.payout,
          type: WalletTransactionType.BET_SETTLEMENT,
          reference: params.reference,
          metadata: {
            stake: params.stake.toFixed(2),
          },
        },
      });

      return tx.wallet.findUnique({ where: { id: params.walletId } });
    });
  }
}
