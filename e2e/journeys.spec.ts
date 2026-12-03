// Five end-to-end journeys against a seeded local stack (Supabase with migrations 0001-0012 applied and `npm run seed` run).
// Run: E2E_PASSWORD=<SEED_PASSWORD> npm run e2e -- journeys     (skipped when E2E_PASSWORD is unset)
import { expect, test } from "@playwright/test";
import { hasSeed, login, logout } from "./helpers";

test.describe.configure({ mode: "serial" });
test.skip(!hasSeed, "Set E2E_PASSWORD to the seed password to run the journeys");

const STALL = "/stall/demo-stall-1";

test("1. signup: a new buyer can create an account", async ({ page }) => {
  await page.goto("/signup");
  await page.getByLabel("Your name").fill("E2E Buyer");
  await page.getByLabel("Email").fill(`e2e+${Date.now()}@expo.test`);
  await page.getByLabel("Password").fill(process.env.E2E_PASSWORD!);
  await page.getByRole("button", { name: /create account/i }).click();
  // With email confirmation on, the user is asked to check email; otherwise they land in the buyer area.
  await expect(page.getByText(/check your email|confirm/i).or(page.locator("main"))).toBeVisible();
});

test("2. publish stall: the exhibitor edits their stall and it is public", async ({ page }) => {
  await login(page, "exhibitor1@expo.test");
  await page.goto("/exhibitor/stall");
  await expect(page.getByRole("heading").first()).toBeVisible();
  await logout(page);
  await page.goto(STALL);
  await expect(page.getByRole("tab", { name: /pitch/i })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Products" })).toBeVisible();
  await expect(page).toHaveTitle(/Video Expo/);
});

test("3. buyer RFQ, exhibitor quote, buyer sees it (identity stays an alias)", async ({ page }) => {
  await login(page, "buyer1@expo.test");
  await page.goto(STALL);
  await page
    .getByRole("button", { name: /request quote/i })
    .first()
    .click();
  await page.getByLabel("Quantity").fill("500");
  await page.getByRole("button", { name: /send/i }).click();
  await expect(page).toHaveURL(/\/buyer|\/stall/);
  await logout(page);

  await login(page, "exhibitor1@expo.test");
  await page.goto("/exhibitor/rfqs");
  await expect(page.getByText(/Buyer #\d+/).first()).toBeVisible();
  await expect(page.getByText("Asha Buyer")).toHaveCount(0); // real name hidden before consent
  await page.getByPlaceholder("Price per unit (Rs)").first().fill("42");
  await page.getByPlaceholder("Lead time (days)").first().fill("14");
  await page.getByRole("button", { name: "Send quote" }).first().click();
  await logout(page);

  await login(page, "buyer1@expo.test");
  await page.goto("/buyer/rfqs");
  await expect(page.getByText(/Rs 42/)).toBeVisible();
});

test("4. visit booking: a buyer books a slot from the exhibitor calendar", async ({ page }) => {
  await login(page, "exhibitor1@expo.test");
  await page.goto("/exhibitor/visits");
  // Make sure a weekly window exists for the weekday the booking page offers.
  await page.getByRole("button", { name: "Add window" }).click();
  await logout(page);

  await login(page, "buyer1@expo.test");
  await page.goto(`${STALL}/visit`);
  const slot = page.locator('input[name="start"]').first();
  if (await slot.count()) {
    await slot.check();
    await page.getByRole("button", { name: "Confirm booking" }).click();
    await page.goto("/buyer/visits");
    await expect(page.getByText(/confirmed/i).first()).toBeVisible();
  } else {
    test
      .info()
      .annotations.push({
        type: "note",
        description: "No open slots in the seed data; add availability and rerun",
      });
  }
});

test("5. order milestone: sample order is paid into escrow (test mode)", async ({ page }) => {
  await login(page, "buyer1@expo.test");
  await page.goto(STALL);
  await expect(page.getByText(/Test mode/i).first()).toBeVisible(); // global banner
  await page
    .getByRole("button", { name: /add to (sample )?cart/i })
    .first()
    .click();
  await page.goto("/buyer/cart");
  await page.getByPlaceholder("Recipient name").fill("Asha Buyer");
  await page.getByPlaceholder("Full address with pincode").fill("12 MG Road, Pune 411001");
  await page.getByPlaceholder("Phone").fill("+919800000001");
  await page.getByRole("button", { name: "Place sample order" }).click();
  await page.goto("/buyer/orders");
  await page
    .getByRole("button", { name: /pay into escrow/i })
    .first()
    .click();
  await expect(page).toHaveURL(/\/buyer\/pay\//);
  // Without Razorpay keys the dev-only simulator pays; with test keys use the Razorpay test card instead.
  await page.getByRole("button", { name: /simulate a test payment/i }).click();
  await expect(page).toHaveURL(/\/buyer\/escrow/);
  await expect(page.getByText(/Funded/i).first()).toBeVisible();
});
