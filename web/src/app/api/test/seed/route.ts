import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";
import { generateReference } from "@/lib/utils";

function isSeedRouteAuthorized(req: NextRequest) {
  const configuredKey = process.env.TEST_SEED_API_KEY;
  if (!configuredKey) {
    return false;
  }

  const supplied = req.headers.get("x-test-seed-key");
  return supplied === configuredKey;
}

function uid(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

async function upsertTestUser(input: {
  prisma: PrismaClient;
  email: string;
  name: string;
  password: string;
  role: "BUYER" | "SELLER" | "ADMIN" | "SUPER_ADMIN" | "TRUST_ADMIN" | "OPS_ADMIN";
  kycStatus?: "NONE" | "PENDING" | "VERIFIED" | "REJECTED";
  emailVerified?: boolean;
  bankName?: string;
  bankCode?: string;
  bankAccountNo?: string;
  bankAccountName?: string;
}) {
  const hashed = await bcrypt.hash(input.password, 12);
  const kycStatus = input.kycStatus ?? "VERIFIED";
  const bvn = kycStatus === "VERIFIED" ? "12345678901" : null;

  return input.prisma.user.upsert({
    where: { email: input.email },
    update: {
      name: input.name,
      password: hashed,
      role: input.role,
      kycStatus,
      bvn,
      emailVerified: input.emailVerified ? new Date() : null,
      bankName: input.bankName,
      bankCode: input.bankCode,
      bankAccountNo: input.bankAccountNo,
      bankAccountName: input.bankAccountName,
    },
    create: {
      email: input.email,
      name: input.name,
      password: hashed,
      role: input.role,
      kycStatus,
      bvn,
      emailVerified: input.emailVerified ? new Date() : null,
      bankName: input.bankName,
      bankCode: input.bankCode,
      bankAccountNo: input.bankAccountNo,
      bankAccountName: input.bankAccountName,
    },
  });
}

async function waitForDatabaseReady(prisma: PrismaClient) {
  const maxAttempts = 15;

  for (let i = 0; i < maxAttempts; i += 1) {
    try {
      await prisma.$queryRaw`SELECT 1`;
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }

  throw new Error("Database did not become ready for test seeding.");
}

export async function POST(req: NextRequest) {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  if (process.env.ENABLE_TEST_SEED_ROUTES !== "1") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  if (!isSeedRouteAuthorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const prisma = new PrismaClient();

  try {
    await waitForDatabaseReady(prisma);

    const body = await req.json();
    const scenario = body?.scenario as string | undefined;
    const password = "StrongPass1";

    if (scenario === "buyer_seller") {
      const suffix = uid("buyer-seller");
      const buyerEmail = `buyer.${suffix}@suredeal.e2e`;
      const sellerEmail = `seller.${suffix}@suredeal.e2e`;

      const buyer = await upsertTestUser({
        prisma,
        email: buyerEmail,
        name: "E2E Buyer",
        password,
        role: "BUYER",
      });

      const seller = await upsertTestUser({
        prisma,
        email: sellerEmail,
        name: "E2E Seller",
        password,
        role: "SELLER",
        bankName: "Wema Bank",
        bankCode: "035",
        bankAccountNo: "0123456789",
        bankAccountName: "E2E Seller",
      });

      return NextResponse.json({
        scenario,
        buyer: { id: buyer.id, email: buyer.email, password },
        seller: { id: seller.id, email: seller.email, password },
      });
    }

    if (scenario === "admin_dispute") {
      const suffix = uid("admin-dispute");
      const adminEmail = `admin.${suffix}@suredeal.e2e`;
      const buyerEmail = `buyer.${suffix}@suredeal.e2e`;
      const sellerEmail = `seller.${suffix}@suredeal.e2e`;

      const admin = await upsertTestUser({
        prisma,
        email: adminEmail,
        name: "E2E Admin",
        password,
        role: "ADMIN",
      });

      const buyer = await upsertTestUser({
        prisma,
        email: buyerEmail,
        name: "E2E Buyer",
        password,
        role: "BUYER",
      });

      const seller = await upsertTestUser({
        prisma,
        email: sellerEmail,
        name: "E2E Seller",
        password,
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
          paymentReference: generateReference("E2E"),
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

      return NextResponse.json({
        scenario,
        admin: { id: admin.id, email: admin.email, password },
        dispute: { id: dispute.id, escrowTitle },
      });
    }

    if (scenario === "mobile_smoke") {
      const suffix = uid("mobile-smoke");
      const buyerEmail = `buyer.${suffix}@suredeal.e2e`;
      const sellerEmail = `seller.${suffix}@suredeal.e2e`;

      const buyer = await upsertTestUser({
        prisma,
        email: buyerEmail,
        name: "Mobile Smoke Buyer",
        password,
        role: "BUYER",
        emailVerified: true,
      });

      const seller = await upsertTestUser({
        prisma,
        email: sellerEmail,
        name: "Mobile Smoke Seller",
        password,
        role: "SELLER",
        emailVerified: true,
        bankName: "Wema Bank",
        bankCode: "035",
        bankAccountNo: "0123456789",
        bankAccountName: "Mobile Smoke Seller",
      });

      const lifecycleEscrow = await prisma.escrow.create({
        data: {
          title: `Mobile Lifecycle ${suffix}`,
          description: "Seeded escrow for mobile lifecycle smoke coverage.",
          amount: BigInt(800000), // NGN 8,000
          currency: "NGN",
          fee: BigInt(16000),
          feePayer: "BUYER",
          status: "FUNDED",
          category: "PRODUCT",
          buyerId: buyer.id,
          sellerId: seller.id,
          paymentReference: generateReference("MSK"),
          paymentMethod: "SEED",
          fundedAt: new Date(),
          inspectionPeriod: 3,
          statusHistory: {
            create: [
              {
                fromStatus: "CREATED",
                toStatus: "AWAITING_PAYMENT",
                changedById: buyer.id,
                reason: "Seeded lifecycle escrow",
              },
              {
                fromStatus: "AWAITING_PAYMENT",
                toStatus: "FUNDED",
                changedById: buyer.id,
                reason: "Seeded funded state",
              },
            ],
          },
          transactions: {
            create: [
              {
                userId: buyer.id,
                type: "FUNDING",
                status: "COMPLETED",
                amount: BigInt(816000), // principal + fee
                currency: "NGN",
                reference: generateReference("MSK-FUND"),
                description: "Seeded funding transaction for mobile smoke",
              },
            ],
          },
        },
      });

      const disputedEscrow = await prisma.escrow.create({
        data: {
          title: `Mobile Dispute ${suffix}`,
          description: "Seeded escrow for dispute/evidence smoke coverage.",
          amount: BigInt(1200000), // NGN 12,000
          currency: "NGN",
          fee: BigInt(24000),
          feePayer: "BUYER",
          status: "DISPUTED",
          category: "PRODUCT",
          buyerId: buyer.id,
          sellerId: seller.id,
          paymentReference: generateReference("MSK-DSP"),
          paymentMethod: "SEED",
          fundedAt: new Date(Date.now() - 60 * 60 * 1000),
          inspectionPeriod: 3,
          statusHistory: {
            create: [
              {
                fromStatus: "CREATED",
                toStatus: "AWAITING_PAYMENT",
                changedById: buyer.id,
                reason: "Seeded dispute escrow",
              },
              {
                fromStatus: "AWAITING_PAYMENT",
                toStatus: "FUNDED",
                changedById: buyer.id,
                reason: "Seeded funded state",
              },
              {
                fromStatus: "FUNDED",
                toStatus: "DISPUTED",
                changedById: buyer.id,
                reason: "Seeded disputed state",
              },
            ],
          },
        },
      });

      const dispute = await prisma.dispute.create({
        data: {
          escrowId: disputedEscrow.id,
          openedById: buyer.id,
          reason: "NOT_AS_DESCRIBED",
          description: "Item delivered but differs from listing for smoke validation.",
          status: "OPEN",
        },
      });

      return NextResponse.json({
        scenario,
        buyer: { id: buyer.id, email: buyer.email, password },
        seller: { id: seller.id, email: seller.email, password },
        lifecycleEscrow: { id: lifecycleEscrow.id },
        dispute: { id: dispute.id, escrowId: disputedEscrow.id },
      });
    }

    return NextResponse.json({ error: "Unknown scenario" }, { status: 400 });
  } catch (error) {
    return NextResponse.json(
      {
        error: "Seed failed",
        details: error instanceof Error ? error.message : "unknown",
      },
      { status: 500 }
    );
  } finally {
    await prisma.$disconnect();
  }
}
