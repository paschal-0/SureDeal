import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "@playwright/test";

const BASE_URL = process.env.SWEEP_BASE_URL || "http://localhost:3001";
const BUYER_EMAIL = process.env.SWEEP_BUYER_EMAIL || "buyer.flowtest@suredeal.local";
const BUYER_PASSWORD = process.env.SWEEP_BUYER_PASSWORD || "SureDealBuyer#2026";
const SELLER_EMAIL = process.env.SWEEP_SELLER_EMAIL || "seller.flowtest@suredeal.local";

const VIEWPORTS = [
  { width: 360, height: 740, label: "360x740" },
  { width: 390, height: 844, label: "390x844" },
  { width: 414, height: 896, label: "414x896" },
  { width: 768, height: 1024, label: "768x1024" },
  { width: 1024, height: 1366, label: "1024x1366" },
];

function buildUniqueTitle() {
  return `Responsive Sweep Escrow ${Date.now()}`;
}

async function login(page) {
  await page.goto(`${BASE_URL}/auth/login`, { waitUntil: "domcontentloaded" });
  await page.locator("#email").fill(BUYER_EMAIL);
  await page.locator("#password").fill(BUYER_PASSWORD);
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL(/\/dashboard(?:\?|$)/, { timeout: 120000 });
}

async function createEscrowAndGetId(page) {
  const title = buildUniqueTitle();
  await page.goto(`${BASE_URL}/dashboard/escrows/new`, { waitUntil: "domcontentloaded" });

  await page.locator('input[placeholder*="Acquisition"]').fill(title);
  await page.locator("textarea").first().fill("Automated responsive sweep escrow creation payload.");
  await page.locator('input[placeholder*="seller@example.com"]').fill(SELLER_EMAIL);
  await page.locator('input[placeholder="0.00"]').fill("25000");
  await page.getByRole("button", { name: /^create escrow$/i }).click();

  await page.waitForURL(/\/dashboard\/escrows\/([^/?#]+)(?:\?|#|$)/, { timeout: 120000 });
  const url = page.url();
  const match = url.match(/\/dashboard\/escrows\/([^/?#]+)/);
  if (!match?.[1]) throw new Error(`Unable to extract escrow id from URL: ${url}`);
  return match[1];
}

async function run() {
  const outDir = path.resolve("test-results", "responsive-sweep");
  await fs.mkdir(outDir, { recursive: true });

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const failures = [];

  try {
    await login(page);
    const escrowId = await createEscrowAndGetId(page);

    const routes = [
      "/dashboard",
      "/dashboard/escrows",
      `/dashboard/escrows/${escrowId}`,
      "/dashboard/escrows/new",
      "/dashboard/disputes",
      "/dashboard/transactions",
      "/dashboard/notifications",
      "/dashboard/settings",
      "/dashboard/kyc",
    ];

    for (const viewport of VIEWPORTS) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });

      for (const route of routes) {
        await page.goto(`${BASE_URL}${route}`, { waitUntil: "domcontentloaded" });
        await page.waitForTimeout(700);

        const analysis = await page.evaluate(() => {
          const viewportWidth = window.innerWidth;
          const docWidth = document.documentElement.scrollWidth;
          const bodyWidth = document.body.scrollWidth;
          const overflow = Math.max(docWidth, bodyWidth) - viewportWidth;

          const offenders = [];
          for (const el of document.querySelectorAll("body *")) {
            const htmlEl = /** @type {HTMLElement} */ (el);
            const style = window.getComputedStyle(htmlEl);
            if (style.display === "none" || style.visibility === "hidden") continue;
            if (htmlEl.offsetWidth === 0 || htmlEl.offsetHeight === 0) continue;

            const rect = htmlEl.getBoundingClientRect();
            if (rect.width <= 0 || rect.height <= 0) continue;

            if (rect.right > viewportWidth + 1 || rect.left < -1) {
              offenders.push({
                tag: el.tagName.toLowerCase(),
                id: htmlEl.id || "",
                className: (htmlEl.className || "").toString().slice(0, 120),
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
            overflow: Number(overflow.toFixed(2)),
            offenders: offenders.slice(0, 8),
          };
        });

        const hasIssue = analysis.overflow > 1 || analysis.offenders.length > 0;
        if (hasIssue) {
          const safeName = `${viewport.label}-${route.replaceAll("/", "_")}`.replace(
            /[^a-zA-Z0-9_.-]/g,
            ""
          );
          const screenshotPath = path.join(outDir, `${safeName}.png`);
          await page.screenshot({ path: screenshotPath, fullPage: true });

          failures.push({
            viewport: viewport.label,
            route,
            analysis,
            screenshotPath,
          });
        }
      }
    }
  } finally {
    await context.close();
    await browser.close();
  }

  if (failures.length > 0) {
    console.error(`Responsive sweep found ${failures.length} issue(s):`);
    for (const failure of failures) {
      console.error(
        `[${failure.viewport}] ${failure.route} overflow=${failure.analysis.overflow} doc=${failure.analysis.docWidth} viewport=${failure.analysis.viewportWidth}`
      );
      console.error(`  offenders=${JSON.stringify(failure.analysis.offenders)}`);
      console.error(`  screenshot=${failure.screenshotPath}`);
    }
    process.exit(1);
  }

  console.log("Responsive sweep passed with no horizontal overflow issues.");
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
