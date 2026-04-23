import { expect, test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { seedBuyerSellerScenario } from "./helpers/db-seed";

const VIEWPORTS = [
  { width: 360, height: 740, label: "360x740" },
  { width: 390, height: 844, label: "390x844" },
  { width: 414, height: 896, label: "414x896" },
  { width: 768, height: 1024, label: "768x1024" },
  { width: 1024, height: 1366, label: "1024x1366" },
];

function createPrismaClient() {
  const databaseUrl = process.env.E2E_DATABASE_URL || process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("E2E_DATABASE_URL or DATABASE_URL must be set for responsive sweep.");
  }

  return new PrismaClient({ datasourceUrl: databaseUrl });
}

test.describe("User-facing responsive sweep", () => {
  test("no horizontal overflow across key user pages", async ({ page }) => {
    test.setTimeout(12 * 60 * 1000);

    const seeded = await seedBuyerSellerScenario();

    const prisma = createPrismaClient();
    let escrowId = "";
    try {
      const created = await prisma.escrow.create({
        data: {
          title: "Responsive Sweep Escrow Product Listing",
          description: "Escrow used to verify responsive layout stability.",
          amount: BigInt(1500000),
          currency: "NGN",
          fee: BigInt(30000),
          status: "FUNDED",
          category: "PRODUCT",
          buyerId: seeded.buyer.id,
          sellerId: seeded.seller.id,
          paymentReference: `RESP-${Date.now()}`,
          inspectionPeriod: 5,
        },
        select: { id: true },
      });
      escrowId = created.id;
    } finally {
      await prisma.$disconnect();
    }

    await page.goto("/auth/login");
    await page.locator('input[type="email"]:visible').first().fill(seeded.buyer.email);
    await page.locator('input[type="password"]:visible').first().fill(seeded.buyer.password);
    await page.getByRole("button", { name: /sign in/i }).click();
    await expect(page).toHaveURL(/\/dashboard(?:\?|$)/);

    const routes = [
      "/dashboard",
      "/dashboard/escrows",
      `/dashboard/escrows/${escrowId}`,
      `/dashboard/escrows/${escrowId}/dispute`,
      "/dashboard/escrows/new",
      "/dashboard/disputes",
      "/dashboard/transactions",
      "/dashboard/notifications",
      "/dashboard/settings",
      "/dashboard/kyc",
    ];

    const failures: string[] = [];

    for (const viewport of VIEWPORTS) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });

      for (const route of routes) {
        await page.goto(route, { waitUntil: "networkidle" });

        const analysis = await page.evaluate(() => {
          const viewportWidth = window.innerWidth;
          const docWidth = document.documentElement.scrollWidth;
          const bodyWidth = document.body.scrollWidth;
          const overflow = Math.max(docWidth, bodyWidth) - viewportWidth;

          const offenders: Array<{
            tag: string;
            className: string;
            id: string;
            right: number;
            left: number;
            width: number;
          }> = [];

          const isVisible = (el: Element) => {
            const htmlEl = el as HTMLElement;
            const style = window.getComputedStyle(htmlEl);
            if (style.display === "none" || style.visibility === "hidden") return false;
            return htmlEl.offsetParent !== null || style.position === "fixed";
          };

          const skipElement = (el: Element) => {
            const htmlEl = el as HTMLElement;
            const className = htmlEl.className || "";
            if (typeof className === "string" && className.includes("no-scrollbar")) return true;
            return false;
          };

          const elements = Array.from(document.querySelectorAll("body *"));
          for (const el of elements) {
            if (!isVisible(el) || skipElement(el)) continue;
            const rect = (el as HTMLElement).getBoundingClientRect();
            if (rect.width <= 0 || rect.height <= 0) continue;

            if (rect.right > viewportWidth + 1 || rect.left < -1) {
              offenders.push({
                tag: el.tagName.toLowerCase(),
                className: ((el as HTMLElement).className || "").toString().slice(0, 120),
                id: (el as HTMLElement).id || "",
                right: Number(rect.right.toFixed(2)),
                left: Number(rect.left.toFixed(2)),
                width: Number(rect.width.toFixed(2)),
              });
            }
          }

          return {
            viewportWidth,
            docWidth,
            bodyWidth,
            overflow,
            offenders: offenders.slice(0, 8),
          };
        });

        if (analysis.overflow > 1 || analysis.offenders.length > 0) {
          failures.push(
            `[${viewport.label}] ${route} overflow=${analysis.overflow} doc=${analysis.docWidth} viewport=${analysis.viewportWidth} offenders=${JSON.stringify(
              analysis.offenders
            )}`
          );
        }
      }
    }

    expect(failures, failures.join("\n\n")).toEqual([]);
  });
});
