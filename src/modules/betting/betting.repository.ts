import { Injectable } from "@nestjs/common";
import {
  Bet,
  BetStatus,
  EventOutcome,
  Prisma,
  SportEventStatus,
  Wallet,
  WalletTransactionType,
} from "@prisma/client";

import { toDecimal } from "../../common/utils/decimal.util";
import { PrismaService } from "../../infra/prisma/prisma.service";

type PrismaTransaction = Prisma.TransactionClient;

@Injectable()
export class BettingRepository {
  constructor(private readonly prisma: PrismaService) {}

  listEvents(params: {
    status?: SportEventStatus;
    league?: string;
    from?: Date;
    to?: Date;
    page: number;
    limit: number;
  }) {
    const where: Prisma.SportEventWhereInput = {
      status: params.status,
      league: params.league,
      startsAt:
        params.from || params.to
          ? {
              gte: params.from,
              lte: params.to,
            }
          : undefined,
    };

    const skip = (params.page - 1) * params.limit;

    return this.prisma.$transaction(async (tx) => {
      const [total, items] = await Promise.all([
        tx.sportEvent.count({ where }),
        tx.sportEvent.findMany({
          where,
          include: {
            odds: {
              where: { isActive: true },
              orderBy: [{ selection: "asc" }, { version: "desc" }],
            },
          },
          orderBy: {
            startsAt: "asc",
          },
          skip,
          take: params.limit,
        }),
      ]);

      return { total, items };
    });
  }

  findEventById(eventId: string) {
    return this.prisma.sportEvent.findUnique({
      where: { id: eventId },
      include: {
        odds: {
          where: { isActive: true },
          orderBy: [{ selection: "asc" }, { version: "desc" }],
        },
      },
    });
  }

  listUserBets(params: {
    userId: string;
    page: number;
    limit: number;
    status?: BetStatus;
  }) {
    const skip = (params.page - 1) * params.limit;
    const where: Prisma.BetWhereInput = {
      userId: params.userId,
      status: params.status,
    };

    return this.prisma.$transaction(async (tx) => {
      const [total, items] = await Promise.all([
        tx.bet.count({ where }),
        tx.bet.findMany({
          where,
          include: {
            event: true,
            odd: true,
          },
          orderBy: { createdAt: "desc" },
          skip,
          take: params.limit,
        }),
      ]);

      return { total, items };
    });
  }

  async createBetWithWalletLock(params: {
    userId: string;
    oddId: string;
    stake: Prisma.Decimal;
  }): Promise<Bet> {
    return this.prisma.$transaction(async (tx) => {
      const odd = await tx.eventOdd.findUnique({
        where: { id: params.oddId },
        include: { event: true },
      });
      if (!odd || !odd.isActive) {
        throw new Error("Odd not available");
      }
      if (
        odd.event.status !== SportEventStatus.SCHEDULED &&
        odd.event.status !== SportEventStatus.LIVE
      ) {
        throw new Error("Event not accepting bets");
      }
      if (odd.event.startsAt.getTime() + 30_000 < Date.now()) {
        throw new Error("Bet window closed for this event");
      }

      const wallet = await tx.wallet.findUnique({
        where: {
          userId: params.userId,
        },
      });
      if (!wallet) {
        throw new Error("Wallet not found");
      }

      await this.lockWalletOrFail({
        tx,
        wallet,
        stake: params.stake,
        reference: `BET_LOCK:${params.userId}:${odd.eventId}:${Date.now()}`,
      });

      const potentialPayout = toDecimal(params.stake.mul(odd.value).toFixed(2));

      const bet = await tx.bet.create({
        data: {
          userId: params.userId,
          walletId: wallet.id,
          eventId: odd.eventId,
          oddId: odd.id,
          selection: odd.selection,
          oddValueSnapshot: odd.value,
          stake: params.stake,
          potentialPayout,
        },
      });

      return bet;
    });
  }

  async settleEvent(params: { eventId: string; result: EventOutcome }) {
    return this.prisma.$transaction(async (tx) => {
      const event = await tx.sportEvent.findUnique({
        where: { id: params.eventId },
      });
      if (!event) {
        throw new Error("Event not found");
      }
      if (
        event.status === SportEventStatus.FINISHED ||
        event.status === SportEventStatus.CANCELLED
      ) {
        throw new Error("Event already closed");
      }

      const finalEvent = await tx.sportEvent.update({
        where: { id: params.eventId },
        data: {
          result: params.result,
          status:
            params.result === EventOutcome.VOID
              ? SportEventStatus.CANCELLED
              : SportEventStatus.FINISHED,
          closedAt: new Date(),
        },
      });

      await tx.eventOdd.updateMany({
        where: { eventId: params.eventId, isActive: true },
        data: { isActive: false },
      });

      const pendingBets = await tx.bet.findMany({
        where: {
          eventId: params.eventId,
          status: BetStatus.PENDING,
        },
      });

      let totalPayout = toDecimal(0);
      let totalSettled = 0;
      for (const bet of pendingBets) {
        const isVoid = params.result === EventOutcome.VOID;
        const isWinner = bet.selection === params.result;
        const payout = isVoid ? bet.stake : isWinner ? bet.potentialPayout : toDecimal(0);
        const finalStatus = isVoid ? BetStatus.VOID : isWinner ? BetStatus.WON : BetStatus.LOST;

        await this.settleSingleBet({
          tx,
          bet,
          payout,
          finalStatus,
        });

        totalPayout = totalPayout.add(payout);
        totalSettled += 1;
      }

      return {
        event: finalEvent,
        totalSettled,
        totalPayout,
      };
    });
  }

  private async lockWalletOrFail(params: {
    tx: PrismaTransaction;
    wallet: Wallet;
    stake: Prisma.Decimal;
    reference: string;
  }): Promise<void> {
    const updated = await params.tx.wallet.updateMany({
      where: {
        id: params.wallet.id,
        availableBalance: {
          gte: params.stake,
        },
      },
      data: {
        availableBalance: {
          decrement: params.stake,
        },
        lockedBalance: {
          increment: params.stake,
        },
      },
    });
    if (updated.count === 0) {
      throw new Error("Insufficient balance");
    }

    await params.tx.walletTransaction.create({
      data: {
        walletId: params.wallet.id,
        type: WalletTransactionType.BET_LOCK,
        amount: params.stake.mul(-1),
        reference: params.reference,
      },
    });
  }

  private async settleSingleBet(params: {
    tx: PrismaTransaction;
    bet: Bet;
    payout: Prisma.Decimal;
    finalStatus: BetStatus;
  }): Promise<void> {
    const moved = await params.tx.wallet.updateMany({
      where: {
        id: params.bet.walletId,
        lockedBalance: {
          gte: params.bet.stake,
        },
      },
      data: {
        lockedBalance: {
          decrement: params.bet.stake,
        },
        availableBalance: {
          increment: params.payout,
        },
      },
    });
    if (moved.count === 0) {
      throw new Error(`Unable to settle wallet for bet ${params.bet.id}`);
    }

    await params.tx.walletTransaction.create({
      data: {
        walletId: params.bet.walletId,
        type: WalletTransactionType.BET_SETTLEMENT,
        amount: params.payout,
        reference: `BET_SETTLEMENT:${params.bet.id}`,
        metadata: {
          stake: params.bet.stake.toFixed(2),
          status: params.finalStatus,
        },
      },
    });

    await params.tx.bet.update({
      where: { id: params.bet.id },
      data: {
        status: params.finalStatus,
        settledPayout: params.payout,
        settledAt: new Date(),
      },
    });
  }
}
