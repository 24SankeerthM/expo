import { expect, type Page } from "@playwright/test";

export const PASSWORD = process.env.E2E_PASSWORD ?? "";
export const hasSeed = Boolean(PASSWORD);

/** Sign in with a seeded demo account (run `npm run seed` first; set E2E_PASSWORD to SEED_PASSWORD). */
export async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page
    .getByRole("button", { name: /log in|sign in/i })
    .first()
    .click();
  await expect(page).toHaveURL(/\/(buyer|exhibitor|admin)/);
}

export async function logout(page: Page) {
  await page.context().clearCookies();
}
