import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from "@nestjs/common";
import { EventOutcome } from "@prisma/client";

import type { AuthenticatedUser } from "../../common/auth/authenticated-user.interface";
import { assertPositiveAmount, decimalToString } from "../../common/utils/decimal.util";
import { RedisService } from "../../infra/redis/redis.service";

import { BettingRepository } from "./betting.repository";
import { CreateBetDto } from "./dto/create-bet.dto";
import { EventsQueryDto } from "./dto/events-query.dto";
import { ListMyBetsQueryDto } from "./dto/list-my-bets-query.dto";

@Injectable()
export class BettingService {
  constructor(
    private readonly bettingRepository: BettingRepository,
    private readonly redisService: RedisService,
  ) {}

  async listEvents(query: EventsQueryDto) {
    const cacheKey = this.buildEventsCacheKey(query);
    const cached = await this.safeGetFromCache<unknown>(cacheKey);
    if (cached) {
      return cached;
    }

    const { total, items } = await this.bettingRepository.listEvents({
      status: query.status,
      league: query.league,
      from: query.from ? new Date(query.from) : undefined,
      to: query.to ? new Date(query.to) : undefined,
      page: query.page,
      limit: query.limit,
    });

    const response = {
      total,
      page: query.page,
      limit: query.limit,
      items: items.map((event) => ({
        id: event.id,
        name: event.name,
        league: event.league,
        status: event.status,
        startsAt: event.startsAt,
        result: event.result,
        odds: event.odds.map((odd) => ({
          id: odd.id,
          selection: odd.selection,
          value: decimalToString(odd.value),
          version: odd.version,
        })),
      })),
    };

    await this.safeSetCache(cacheKey, response, 15);
    return response;
  }

  async getEventById(eventId: string) {
    const cacheKey = `event:${eventId}`;
    const cached = await this.safeGetFromCache<unknown>(cacheKey);
    if (cached) {
      return cached;
    }

    const event = await this.bettingRepository.findEventById(eventId);
    if (!event) {
      throw new NotFoundException("Event not found");
    }

    const response = {
      id: event.id,
      name: event.name,
      league: event.league,
      status: event.status,
      startsAt: event.startsAt,
      result: event.result,
      odds: event.odds.map((odd) => ({
        id: odd.id,
        selection: odd.selection,
        value: decimalToString(odd.value),
        version: odd.version,
      })),
    };

    await this.safeSetCache(cacheKey, response, 15);
    return response;
  }

  async createBet(user: AuthenticatedUser, dto: CreateBetDto) {
    const stake = assertPositiveAmount(dto.stake, "stake");

    try {
      const bet = await this.bettingRepository.createBetWithWalletLock({
        userId: user.sub,
        oddId: dto.oddId,
        stake,
      });

      return {
        id: bet.id,
        status: bet.status,
        stake: decimalToString(bet.stake),
        oddValueSnapshot: decimalToString(bet.oddValueSnapshot),
        potentialPayout: decimalToString(bet.potentialPayout),
        selection: bet.selection,
        eventId: bet.eventId,
        oddId: bet.oddId,
        createdAt: bet.createdAt,
      };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "Unable to create bet";
      if (message.includes("Insufficient")) {
        throw new BadRequestException("Insufficient balance");
      }
      if (message.includes("not available") || message.includes("not accepting")) {
        throw new UnprocessableEntityException(message);
      }
      if (message.includes("window closed")) {
        throw new UnprocessableEntityException(message);
      }
      if (message.includes("Wallet not found")) {
        throw new NotFoundException("Wallet not found");
      }
      throw error;
    }
  }

  async listMyBets(user: AuthenticatedUser, query: ListMyBetsQueryDto) {
    const { total, items } = await this.bettingRepository.listUserBets({
      userId: user.sub,
      page: query.page,
      limit: query.limit,
      status: query.status,
    });

    return {
      total,
      page: query.page,
      limit: query.limit,
      items: items.map((bet) => ({
        id: bet.id,
        status: bet.status,
        selection: bet.selection,
        stake: decimalToString(bet.stake),
        oddValueSnapshot: decimalToString(bet.oddValueSnapshot),
        potentialPayout: decimalToString(bet.potentialPayout),
        settledPayout: decimalToString(bet.settledPayout),
        createdAt: bet.createdAt,
        settledAt: bet.settledAt,
        event: {
          id: bet.event.id,
          name: bet.event.name,
          league: bet.event.league,
          status: bet.event.status,
          result: bet.event.result,
          startsAt: bet.event.startsAt,
        },
      })),
    };
  }

  async closeEventAndSettle(params: {
    eventId: string;
    result: EventOutcome;
  }) {
    let settled;
    try {
      settled = await this.bettingRepository.settleEvent({
        eventId: params.eventId,
        result: params.result,
      });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "Unable to settle event";
      if (message.includes("not found")) {
        throw new NotFoundException(message);
      }
      if (message.includes("already closed")) {
        throw new BadRequestException(message);
      }
      throw error;
    }

    return {
      eventId: settled.event.id,
      finalStatus: settled.event.status,
      result: settled.event.result,
      totalSettledBets: settled.totalSettled,
      totalPayout: decimalToString(settled.totalPayout),
      closedAt: settled.event.closedAt,
    };
  }

  async invalidateEventsCache(eventId?: string): Promise<void> {
    const tasks: Array<Promise<unknown>> = [this.redisService.delByPattern("events:*")];
    if (eventId) {
      tasks.push(this.redisService.del(`event:${eventId}`));
    }

    await Promise.all(tasks).catch(() => undefined);
  }

  private buildEventsCacheKey(query: EventsQueryDto): string {
    return [
      "events",
      query.status ?? "ALL",
      query.league ?? "ALL",
      query.from ?? "ANY",
      query.to ?? "ANY",
      query.page,
      query.limit,
    ].join(":");
  }

  private async safeGetFromCache<T>(key: string): Promise<T | null> {
    try {
      return await this.redisService.getJson<T>(key);
    } catch {
      return null;
    }
  }

  private async safeSetCache(key: string, value: unknown, ttlSeconds: number): Promise<void> {
    try {
      await this.redisService.setJson(key, value, ttlSeconds);
    } catch {
      return;
    }
  }
}
