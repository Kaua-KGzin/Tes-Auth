import { Injectable, NotFoundException } from "@nestjs/common";
import { IdentityStatus } from "@prisma/client";

import type { AuthenticatedUser } from "../../common/auth/authenticated-user.interface";

import { UsersRepository } from "./users.repository";

@Injectable()
export class UsersService {
  constructor(private readonly usersRepository: UsersRepository) {}

  async getMe(user: AuthenticatedUser) {
    const found = await this.usersRepository.findByIdWithWallet(user.sub);
    if (!found) {
      throw new NotFoundException("User not found");
    }

    return {
      id: found.id,
      email: found.email,
      fullName: found.fullName,
      role: found.role,
      identityStatus: found.identityStatus,
      isActive: found.isActive,
      createdAt: found.createdAt,
      wallet: found.wallet
        ? {
            id: found.wallet.id,
            availableBalance: String(found.wallet.availableBalance),
            lockedBalance: String(found.wallet.lockedBalance),
          }
        : null,
    };
  }

  async simulateIdentityVerification(params: {
    user: AuthenticatedUser;
    documentId: string;
  }) {
    const normalizedDocument = params.documentId.replace(/\s+/g, "").toUpperCase();

    const status =
      normalizedDocument.length >= 10 ? IdentityStatus.VERIFIED : IdentityStatus.REJECTED;

    const result = await this.usersRepository.createOrUpdateIdentity({
      userId: params.user.sub,
      documentId: normalizedDocument,
      status,
      reviewedBy: "AUTOMATED_SIMULATION_ENGINE",
    });

    return {
      userId: result.user.id,
      status,
      reason:
        status === IdentityStatus.VERIFIED
          ? "Document matches simulation acceptance rules"
          : "Document failed simulation acceptance rules",
      reviewedAt: result.verification.reviewedAt,
    };
  }
}
