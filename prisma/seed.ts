import { PrismaClient, UserRole } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

/* First login (owner). Then run mill.seed.ts for storage areas, machines, grades, stages. */
async function main() {
  const email = process.env.SEED_ADMIN_EMAIL || "owner@example.com";
  const password = process.env.SEED_ADMIN_PASSWORD;

  if (!password) {
    throw new Error("SEED_ADMIN_PASSWORD environment variable is required");
  }

  await prisma.user.upsert({
    where: { email },
    update: {},
    create: {
      name: "Mill Owner",
      email,
      password: await bcrypt.hash(password, 12),
      role: UserRole.OWNER,
      preferredLocale: "FR",
    },
  });

  console.log(`Owner ready: ${email}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
