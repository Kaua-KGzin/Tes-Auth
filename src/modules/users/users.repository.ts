import { Injectable } from "@nestjs/common";
import { IdentityStatus, User, Wallet } from "@prisma/client";

import { PrismaService } from "../../infra/prisma/prisma.service";

type UserWithWallet = User & { wallet: Wallet | null };

@Injectable()
export class UsersRepository {
  constructor(private readonly prisma: PrismaService) {}

  findByIdWithWallet(userId: string): Promise<UserWithWallet | null> {
    return this.prisma.user.findUnique({
      where: { id: userId },
      include: { wallet: true },
    });
  }

  async createOrUpdateIdentity(params: {
    userId: string;
    documentId: string;
    status: IdentityStatus;
    reviewedBy: string;
  }) {
    return this.prisma.$transaction(async (tx) => {
      const verification = await tx.identityVerification.upsert({
        where: { userId: params.userId },
        update: {
          documentId: params.documentId,
          status: params.status,
          reviewedBy: params.reviewedBy,
          reviewedAt: new Date(),
        },
        create: {
          userId: params.userId,
          documentId: params.documentId,
          status: params.status,
          reviewedBy: params.reviewedBy,
          reviewedAt: new Date(),
        },
      });

      const user = await tx.user.update({
        where: { id: params.userId },
        data: { identityStatus: params.status },
        include: { wallet: true },
      });

      return {
        verification,
        user,
      };
    });
  }
}
