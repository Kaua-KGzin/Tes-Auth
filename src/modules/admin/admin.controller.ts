import { Body, Controller, Get, Param, Patch, Post, UseGuards } from "@nestjs/common";
import { UserRole } from "@prisma/client";

import type { AuthenticatedUser } from "../../common/auth/authenticated-user.interface";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { Roles } from "../../common/decorators/roles.decorator";
import { RolesGuard } from "../../common/guards/roles.guard";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";

import { AdminService } from "./admin.service";
import { CloseEventDto } from "./dto/close-event.dto";
import { CreateEventDto } from "./dto/create-event.dto";
import { UpdateOddDto } from "./dto/update-odd.dto";

@Controller("admin")
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Post("events")
  createEvent(@CurrentUser() admin: AuthenticatedUser, @Body() dto: CreateEventDto) {
    return this.adminService.createEvent(admin, dto);
  }

  @Patch("events/:eventId/odds")
  updateOdd(@Param("eventId") eventId: string, @Body() dto: UpdateOddDto) {
    return this.adminService.updateOdd(eventId, dto);
  }

  @Post("events/:eventId/close")
  closeEvent(
    @CurrentUser() admin: AuthenticatedUser,
    @Param("eventId") eventId: string,
    @Body() dto: CloseEventDto,
  ) {
    return this.adminService.closeEvent(admin, eventId, dto);
  }

  @Get("metrics")
  metrics() {
    return this.adminService.metrics();
  }
}
