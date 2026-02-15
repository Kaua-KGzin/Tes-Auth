import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from "@nestjs/common";
import { IdentityStatus, Prisma } from "@prisma/client";

import type { AuthenticatedUser } from "../../common/auth/authenticated-user.interface";
import {
  assertPositiveAmount,
  decimalToString,
  toDecimal,
} from "../../common/utils/decimal.util";
import { UsersRepository } from "../users/users.repository";

import { DepositDto } from "./dto/deposit.dto";
import { WalletTransactionsQueryDto } from "./dto/wallet-transactions-query.dto";
import { WithdrawDto } from "./dto/withdraw.dto";
import { WalletRepository } from "./wallet.repository";

@Injectable()
export class WalletService {
  constructor(
    private readonly walletRepository: WalletRepository,
    private readonly usersRepository: UsersRepository,
  ) {}

  async getMyWallet(user: AuthenticatedUser) {
    const wallet = await this.walletRepository.findByUserId(user.sub);
    if (!wallet) {
      throw new NotFoundException("Wallet not found");
    }

    return {
      id: wallet.id,
      availableBalance: decimalToString(wallet.availableBalance),
      lockedBalance: decimalToString(wallet.lockedBalance),
      updatedAt: wallet.updatedAt,
    };
  }

  async deposit(user: AuthenticatedUser, dto: DepositDto) {
    const wallet = await this.walletRepository.findByUserId(user.sub);
    if (!wallet) {
      throw new NotFoundException("Wallet not found");
    }

    const amount = assertPositiveAmount(dto.amount);
    const updated = await this.walletRepository.deposit({
      walletId: wallet.id,
      amount,
      reference: `DEPOSIT:${user.sub}:${Date.now()}`,
    });

    return {
      walletId: updated.id,
      availableBalance: decimalToString(updated.availableBalance),
      lockedBalance: decimalToString(updated.lockedBalance),
    };
  }

  async withdraw(user: AuthenticatedUser, dto: WithdrawDto) {
    const userEntity = await this.usersRepository.findByIdWithWallet(user.sub);
    if (!userEntity?.wallet) {
      throw new NotFoundException("Wallet not found");
    }

    if (userEntity.identityStatus !== IdentityStatus.VERIFIED) {
      throw new UnprocessableEntityException(
        "Identity must be VERIFIED before withdrawals are allowed",
      );
    }

    const amount = assertPositiveAmount(dto.amount);
    const updated = await this.walletRepository.withdraw({
      walletId: userEntity.wallet.id,
      amount,
      reference: `WITHDRAWAL:${user.sub}:${Date.now()}`,
    });

    if (!updated) {
      throw new BadRequestException("Insufficient available balance");
    }

    return {
      walletId: updated.id,
      availableBalance: decimalToString(updated.availableBalance),
      lockedBalance: decimalToString(updated.lockedBalance),
    };
  }

  async listMyTransactions(user: AuthenticatedUser, query: WalletTransactionsQueryDto) {
    const wallet = await this.walletRepository.findByUserId(user.sub);
    if (!wallet) {
      throw new NotFoundException("Wallet not found");
    }

    const { total, items } = await this.walletRepository.listTransactions({
      walletId: wallet.id,
      page: query.page,
      limit: query.limit,
    });

    return {
      total,
      page: query.page,
      limit: query.limit,
      items: items.map((item) => ({
        id: item.id,
        type: item.type,
        status: item.status,
        amount: decimalToString(item.amount),
        reference: item.reference,
        metadata: item.metadata,
        createdAt: item.createdAt,
      })),
    };
  }

  async lockBalanceForBet(params: {
    userId: string;
    amount: Prisma.Decimal | number | string;
    reference: string;
  }) {
    const wallet = await this.walletRepository.findByUserId(params.userId);
    if (!wallet) {
      throw new NotFoundException("Wallet not found");
    }

    const amount = assertPositiveAmount(params.amount);
    const updated = await this.walletRepository.lockFunds({
      walletId: wallet.id,
      amount,
      reference: params.reference,
    });

    if (!updated) {
      throw new BadRequestException("Insufficient available balance");
    }

    return updated;
  }

  async unlockBalanceForBet(params: {
    walletId: string;
    amount: Prisma.Decimal | number | string;
    reference: string;
  }) {
    const amount = assertPositiveAmount(params.amount);
    const updated = await this.walletRepository.unlockFunds({
      walletId: params.walletId,
      amount,
      reference: params.reference,
    });

    if (!updated) {
      throw new BadRequestException("Unable to unlock funds for this wallet");
    }

    return updated;
  }

  async settleBetFromLockedBalance(params: {
    walletId: string;
    stake: Prisma.Decimal | number | string;
    payout: Prisma.Decimal | number | string;
    reference: string;
  }) {
    const stake = assertPositiveAmount(params.stake, "stake");
    const payout = toDecimal(params.payout);

    if (payout.lt(0)) {
      throw new BadRequestException("payout cannot be negative");
    }

    const updated = await this.walletRepository.settleFromLockedBalance({
      walletId: params.walletId,
      stake,
      payout,
      reference: params.reference,
    });

    if (!updated) {
      throw new BadRequestException("Unable to settle locked balance");
    }

    return updated;
  }
}
