import { Controller, Get, Param, Post, Body, Query, UseGuards } from "@nestjs/common";

import type { AuthenticatedUser } from "../../common/auth/authenticated-user.interface";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";

import { BettingService } from "./betting.service";
import { CreateBetDto } from "./dto/create-bet.dto";
import { EventsQueryDto } from "./dto/events-query.dto";
import { ListMyBetsQueryDto } from "./dto/list-my-bets-query.dto";

@Controller()
export class BettingController {
  constructor(private readonly bettingService: BettingService) {}

  @Get("events")
  listEvents(@Query() query: EventsQueryDto) {
    return this.bettingService.listEvents(query);
  }

  @Get("events/:eventId")
  getEvent(@Param("eventId") eventId: string) {
    return this.bettingService.getEventById(eventId);
  }

  @UseGuards(JwtAuthGuard)
  @Post("bets")
  placeBet(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateBetDto) {
    return this.bettingService.createBet(user, dto);
  }

  @UseGuards(JwtAuthGuard)
  @Get("bets/me")
  listMyBets(@CurrentUser() user: AuthenticatedUser, @Query() query: ListMyBetsQueryDto) {
    return this.bettingService.listMyBets(user, query);
  }
}
