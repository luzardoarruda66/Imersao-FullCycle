import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { account, expect, openUserMenu, signIn, test } from "./fixtures";

const html = (page: Page) => page.locator("html");
const background = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);

/** Anda com `Tab` até o `ThemeToggle`: prova que ele é alcançável só pelo teclado. */
async function focusToggle(page: Page) {
  const toggle = page.getByRole("button", { name: /^Usar tema/ });
  await expect(toggle).toHaveCount(1);
  for (let i = 0; i < 100; i++) {
    if (await toggle.evaluate((element) => element === document.activeElement)) return toggle;
    await page.keyboard.press("Tab");
  }
  throw new Error("O foco não chegou no ThemeToggle por teclado.");
}

test.describe("Tema claro e escuro", () => {
  test("segue o sistema até a escolha, que vale sem piscar ao recarregar, em Entrar e ao voltar", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    // O tema do `<html>` no instante em que o `<body>` aparece, antes de qualquer pintura dele.
    await page.addInitScript(() => {
      new MutationObserver((_, observer) => {
        if (!document.body) return;
        (window as { themeAtBody?: string | null }).themeAtBody = document.documentElement.getAttribute("data-theme");
        observer.disconnect();
      }).observe(document, { childList: true, subtree: true });
    });
    const themeAtBody = () => page.evaluate(() => (window as { themeAtBody?: string | null }).themeAtBody);

    const acc = account("link");
    await signIn(page, acc);
    await expect(html(page)).not.toHaveAttribute("data-theme", /.*/);
    const light = await background(page);
    await expect(page.getByRole("button", { name: "Usar tema escuro" })).toBeVisible();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

    await focusToggle(page);
    await page.keyboard.press("Enter");
    await expect(html(page)).toHaveAttribute("data-theme", "dark");
    expect(await background(page)).not.toBe(light);
    await expect(page.getByRole("button", { name: "Usar tema claro" })).toBeVisible();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

    await page.reload();
    await expect(html(page)).toHaveAttribute("data-theme", "dark");
    expect(await themeAtBody()).toBe("dark");

    await openUserMenu(page);
    await page.getByRole("menuitem", { name: "Sair do Full Cycle" }).click();
    await expect(page).toHaveURL(/\/entrar/);
    await page.reload();
    expect(await themeAtBody()).toBe("dark");
    await expect(html(page)).toHaveAttribute("data-theme", "dark");

    await signIn(page, acc);
    await expect(html(page)).toHaveAttribute("data-theme", "dark");
  });
});
