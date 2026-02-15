import { PrismaClient, UserRole } from "@prisma/client";
import * as bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main(): Promise<void> {
  const adminEmail = "admin@bet.local";
  const passwordHash = await bcrypt.hash("Admin@123456", 12);

  await prisma.user.upsert({
    where: { email: adminEmail },
    update: {
      role: UserRole.ADMIN,
      isActive: true,
    },
    create: {
      email: adminEmail,
      fullName: "Platform Admin",
      role: UserRole.ADMIN,
      passwordHash,
      identityStatus: "VERIFIED",
      wallet: {
        create: {
          availableBalance: 0,
          lockedBalance: 0,
        },
      },
    },
  });
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error) => {
    // eslint-disable-next-line no-console
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
