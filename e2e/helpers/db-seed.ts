import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

const E2E_PASSWORD = "StrongPass1";

type BuyerSellerSeed = {
  buyer: { id: string; email: string; password: string };
  seller: { id: string; email: string; password: string };
};

type AdminDisputeSeed = {
  admin: { id: string; email: string; password: string };
  dispute: { id: string; escrowId: string; escrowTitle: string };
};

function uid(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function buildReference(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

async function waitForDatabaseReady(prisma: PrismaClient) {
  const maxAttempts = 30;
  let lastError: unknown;

  for (let i = 0; i < maxAttempts; i += 1) {
    try {
      await prisma.$queryRawUnsafe("SELECT 1");
      return;
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }

  const details = lastError instanceof Error ? lastError.message : "unknown";
  throw new Error(`Database did not become ready for test seeding: ${details}`);
}

async function upsertTestUser(input: {
  prisma: PrismaClient;
  email: string;
  name: string;
  role: "BUYER" | "SELLER" | "ADMIN" | "TRUST_ADMIN" | "OPS_ADMIN" | "SUPER_ADMIN";
  kycStatus?: "NONE" | "PENDING" | "VERIFIED" | "REJECTED";
  bankName?: string;
  bankCode?: string;
  bankAccountNo?: string;
  bankAccountName?: string;
}) {
  const hashedPassword = await bcrypt.hash(E2E_PASSWORD, 12);
  const kycStatus = input.kycStatus ?? "VERIFIED";
  const bvn = kycStatus === "VERIFIED" ? "12345678901" : null;

  return input.prisma.user.upsert({
    where: { email: input.email },
    update: {
      name: input.name,
      password: hashedPassword,
      role: input.role,
      kycStatus,
      bvn,
      emailVerified: new Date(),
      bankName: input.bankName,
      bankCode: input.bankCode,
      bankAccountNo: input.bankAccountNo,
      bankAccountName: input.bankAccountName,
    },
    create: {
      email: input.email,
      name: input.name,
      password: hashedPassword,
      role: input.role,
      kycStatus,
      bvn,
      emailVerified: new Date(),
      bankName: input.bankName,
      bankCode: input.bankCode,
      bankAccountNo: input.bankAccountNo,
      bankAccountName: input.bankAccountName,
    },
  });
}

function createPrismaClient() {
  const databaseUrl = process.env.E2E_DATABASE_URL || process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error(
      "E2E database URL is missing. Set E2E_DATABASE_URL or DATABASE_URL."
    );
  }

  return new PrismaClient({ datasourceUrl: databaseUrl });
}

export async function seedBuyerSellerScenario(): Promise<BuyerSellerSeed> {
  const prisma = createPrismaClient();

  try {
    await waitForDatabaseReady(prisma);

    const suffix = uid("buyer-seller");
    const buyerEmail = `buyer.${suffix}@suredeal.test`;
    const sellerEmail = `seller.${suffix}@suredeal.test`;

    const buyer = await upsertTestUser({
      prisma,
      email: buyerEmail,
      name: "E2E Buyer",
      role: "BUYER",
    });

    const seller = await upsertTestUser({
      prisma,
      email: sellerEmail,
      name: "E2E Seller",
      role: "SELLER",
      bankName: "Wema Bank",
      bankCode: "035",
      bankAccountNo: "0123456789",
      bankAccountName: "E2E Seller",
    });

    return {
      buyer: { id: buyer.id, email: buyer.email, password: E2E_PASSWORD },
      seller: { id: seller.id, email: seller.email, password: E2E_PASSWORD },
    };
  } finally {
    await prisma.$disconnect();
  }
}

export async function seedAdminDisputeScenario(): Promise<AdminDisputeSeed> {
  const prisma = createPrismaClient();

  try {
    await waitForDatabaseReady(prisma);

    const suffix = uid("admin-dispute");
    const adminEmail = `admin.${suffix}@suredeal.test`;
    const buyerEmail = `buyer.${suffix}@suredeal.test`;
    const sellerEmail = `seller.${suffix}@suredeal.test`;

    const admin = await upsertTestUser({
      prisma,
      email: adminEmail,
      name: "E2E Admin",
      role: "ADMIN",
    });

    const buyer = await upsertTestUser({
      prisma,
      email: buyerEmail,
      name: "E2E Buyer",
      role: "BUYER",
    });

    const seller = await upsertTestUser({
      prisma,
      email: sellerEmail,
      name: "E2E Seller",
      role: "SELLER",
      bankName: "Wema Bank",
      bankCode: "035",
      bankAccountNo: "0123456789",
      bankAccountName: "E2E Seller",
    });

    const escrowTitle = `E2E Dispute ${suffix}`;
    const escrow = await prisma.escrow.create({
      data: {
        title: escrowTitle,
        description: "E2E dispute scenario",
        amount: BigInt(2000000),
        currency: "NGN",
        fee: BigInt(40000),
        status: "DISPUTED",
        category: "PRODUCT",
        buyerId: buyer.id,
        sellerId: seller.id,
        paymentReference: buildReference("E2E"),
        inspectionPeriod: 3,
        statusHistory: {
          create: [
            {
              fromStatus: "CREATED",
              toStatus: "AWAITING_PAYMENT",
              changedById: buyer.id,
              reason: "E2E seeded escrow",
            },
            {
              fromStatus: "AWAITING_PAYMENT",
              toStatus: "FUNDED",
              changedById: buyer.id,
              reason: "E2E funded",
            },
            {
              fromStatus: "FUNDED",
              toStatus: "DISPUTED",
              changedById: buyer.id,
              reason: "E2E dispute opened",
            },
          ],
        },
      },
    });

    const dispute = await prisma.dispute.create({
      data: {
        escrowId: escrow.id,
        openedById: buyer.id,
        reason: "NON_DELIVERY",
        description: "Seller did not deliver within agreed timeline.",
        status: "OPEN",
      },
    });

    return {
      admin: { id: admin.id, email: admin.email, password: E2E_PASSWORD },
      dispute: { id: dispute.id, escrowId: escrow.id, escrowTitle },
    };
  } finally {
    await prisma.$disconnect();
  }
}
