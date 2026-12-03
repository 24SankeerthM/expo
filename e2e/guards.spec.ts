import { expect, test } from "@playwright/test";

test("signed-out users are sent to login from protected areas", async ({ page }) => {
  for (const path of ["/buyer", "/exhibitor", "/admin", "/dashboard"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login$/);
  }
});

test("signup page renders", async ({ page }) => {
  await page.goto("/signup");
  await expect(page.getByText("Create account").first()).toBeVisible();
});

test("landing page and header render", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: "Sign up" }).first()).toBeVisible();
});

test("magic-link toggle shows on login", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: /magic link/i }).click();
  await expect(page.getByLabel("Password")).toHaveCount(0);
});
