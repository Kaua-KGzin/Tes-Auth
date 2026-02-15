import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { EventOutcome } from "@prisma/client";

import type { AuthenticatedUser } from "../../common/auth/authenticated-user.interface";
import { decimalToString } from "../../common/utils/decimal.util";
import { BettingService } from "../betting/betting.service";

import { AdminRepository } from "./admin.repository";
import { CloseEventDto } from "./dto/close-event.dto";
import { CreateEventDto } from "./dto/create-event.dto";
import { UpdateOddDto } from "./dto/update-odd.dto";

@Injectable()
export class AdminService {
  constructor(
    private readonly adminRepository: AdminRepository,
    private readonly bettingService: BettingService,
  ) {}

  async createEvent(admin: AuthenticatedUser, dto: CreateEventDto) {
    const startsAt = new Date(dto.startsAt);
    if (startsAt.getTime() <= Date.now()) {
      throw new BadRequestException("Event start date must be in the future");
    }

    const event = await this.adminRepository.createEvent({
      name: dto.name,
      league: dto.league,
      startsAt,
      createdById: admin.sub,
      homeOdd: dto.homeOdd,
      awayOdd: dto.awayOdd,
      drawOdd: dto.drawOdd,
    });
    await this.bettingService.invalidateEventsCache(event.id);

    return {
      id: event.id,
      name: event.name,
      league: event.league,
      status: event.status,
      startsAt: event.startsAt,
      odds: event.odds.map((odd) => ({
        id: odd.id,
        selection: odd.selection,
        value: decimalToString(odd.value),
        version: odd.version,
      })),
    };
  }

  async updateOdd(eventId: string, dto: UpdateOddDto) {
    if (dto.selection === EventOutcome.VOID) {
      throw new BadRequestException("VOID cannot be used as odd selection");
    }

    try {
      const result = await this.adminRepository.updateOdd({
        eventId,
        selection: dto.selection,
        value: dto.value,
      });
      await this.bettingService.invalidateEventsCache(eventId);

      return {
        eventId: result.event.id,
        eventStatus: result.event.status,
        selection: result.odd.selection,
        value: decimalToString(result.odd.value),
        version: result.odd.version,
        updatedAt: result.odd.updatedAt,
      };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "Unable to update odd";
      if (message.includes("not found")) {
        throw new NotFoundException(message);
      }
      if (message.includes("closed")) {
        throw new BadRequestException(message);
      }
      throw error;
    }
  }

  async closeEvent(admin: AuthenticatedUser, eventId: string, dto: CloseEventDto) {
    const result = await this.bettingService.closeEventAndSettle({
      eventId,
      result: dto.result,
    });
    await this.bettingService.invalidateEventsCache(eventId);

    return {
      ...result,
      closedBy: admin.sub,
    };
  }

  metrics() {
    return this.adminRepository.getBasicMetrics();
  }
}
