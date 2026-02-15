import { Body, Controller, Get, Post, Query, UseGuards } from "@nestjs/common";

import type { AuthenticatedUser } from "../../common/auth/authenticated-user.interface";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";

import { DepositDto } from "./dto/deposit.dto";
import { WalletTransactionsQueryDto } from "./dto/wallet-transactions-query.dto";
import { WithdrawDto } from "./dto/withdraw.dto";
import { WalletService } from "./wallet.service";

@Controller("wallet")
@UseGuards(JwtAuthGuard)
export class WalletController {
  constructor(private readonly walletService: WalletService) {}

  @Get()
  getWallet(@CurrentUser() user: AuthenticatedUser) {
    return this.walletService.getMyWallet(user);
  }

  @Post("deposit")
  deposit(@CurrentUser() user: AuthenticatedUser, @Body() dto: DepositDto) {
    return this.walletService.deposit(user, dto);
  }

  @Post("withdraw")
  withdraw(@CurrentUser() user: AuthenticatedUser, @Body() dto: WithdrawDto) {
    return this.walletService.withdraw(user, dto);
  }

  @Get("transactions")
  transactions(@CurrentUser() user: AuthenticatedUser, @Query() query: WalletTransactionsQueryDto) {
    return this.walletService.listMyTransactions(user, query);
  }
}
