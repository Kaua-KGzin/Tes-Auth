import { Module } from "@nestjs/common";

import { AuthModule } from "../auth/auth.module";

import { BettingController } from "./betting.controller";
import { BettingRepository } from "./betting.repository";
import { BettingService } from "./betting.service";

@Module({
  imports: [AuthModule],
  controllers: [BettingController],
  providers: [BettingService, BettingRepository],
  exports: [BettingService, BettingRepository],
})
export class BettingModule {}
