import { Injectable } from "@nestjs/common";
import { EventOutcome, Prisma, SportEventStatus } from "@prisma/client";

import { decimalToString, toDecimal } from "../../common/utils/decimal.util";
import { PrismaService } from "../../infra/prisma/prisma.service";

@Injectable()
export class AdminRepository {
  constructor(private readonly prisma: PrismaService) {}

  createEvent(params: {
    name: string;
    league: string;
    startsAt: Date;
    createdById: string;
    homeOdd: number;
    awayOdd: number;
    drawOdd?: number;
  }) {
    const oddsData: Prisma.EventOddCreateWithoutEventInput[] = [
      {
        selection: EventOutcome.HOME,
        value: toDecimal(params.homeOdd),
        version: 1,
        isActive: true,
      },
      {
        selection: EventOutcome.AWAY,
        value: toDecimal(params.awayOdd),
        version: 1,
        isActive: true,
      },
    ];

    if (params.drawOdd) {
      oddsData.push({
        selection: EventOutcome.DRAW,
        value: toDecimal(params.drawOdd),
        version: 1,
        isActive: true,
      });
    }

    return this.prisma.sportEvent.create({
      data: {
        name: params.name,
        league: params.league,
        startsAt: params.startsAt,
        createdById: params.createdById,
        status: SportEventStatus.SCHEDULED,
        odds: {
          create: oddsData,
        },
      },
      include: {
        odds: true,
      },
    });
  }

  async updateOdd(params: { eventId: string; selection: EventOutcome; value: number }) {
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
        throw new Error("Cannot update odds for closed event");
      }

      const latest = await tx.eventOdd.findFirst({
        where: {
          eventId: params.eventId,
          selection: params.selection,
        },
        orderBy: {
          version: "desc",
        },
      });

      await tx.eventOdd.updateMany({
        where: {
          eventId: params.eventId,
          selection: params.selection,
          isActive: true,
        },
        data: {
          isActive: false,
        },
      });

      const newOdd = await tx.eventOdd.create({
        data: {
          eventId: params.eventId,
          selection: params.selection,
          value: toDecimal(params.value),
          isActive: true,
          version: latest ? latest.version + 1 : 1,
        },
      });

      return {
        event,
        odd: newOdd,
      };
    });
  }

  async getBasicMetrics() {
    return this.prisma.$transaction(async (tx) => {
      const [users, events, bets, stakeAgg, payoutAgg] = await Promise.all([
        tx.user.count(),
        tx.sportEvent.groupBy({
          by: ["status"],
          _count: {
            _all: true,
          },
        }),
        tx.bet.groupBy({
          by: ["status"],
          _count: {
            _all: true,
          },
        }),
        tx.bet.aggregate({
          _sum: {
            stake: true,
          },
        }),
        tx.bet.aggregate({
          _sum: {
            settledPayout: true,
          },
        }),
      ]);

      return {
        usersTotal: users,
        eventStatusCounts: events.reduce<Record<string, number>>((acc, item) => {
          acc[item.status] = item._count._all;
          return acc;
        }, {}),
        betStatusCounts: bets.reduce<Record<string, number>>((acc, item) => {
          acc[item.status] = item._count._all;
          return acc;
        }, {}),
        totalStakeVolume: decimalToString(stakeAgg._sum.stake) ?? "0.00",
        totalSettledPayout: decimalToString(payoutAgg._sum.settledPayout) ?? "0.00",
      };
    });
  }
}
