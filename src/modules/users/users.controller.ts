import { Body, Controller, Get, Post, UseGuards } from "@nestjs/common";

import type { AuthenticatedUser } from "../../common/auth/authenticated-user.interface";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";

import { VerifyIdentityDto } from "./dto/verify-identity.dto";
import { UsersService } from "./users.service";

@Controller("users")
@UseGuards(JwtAuthGuard)
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get("me")
  me(@CurrentUser() user: AuthenticatedUser) {
    return this.usersService.getMe(user);
  }

  @Post("identity/verify")
  verifyIdentity(@CurrentUser() user: AuthenticatedUser, @Body() dto: VerifyIdentityDto) {
    return this.usersService.simulateIdentityVerification({
      user,
      documentId: dto.documentId,
    });
  }
}
