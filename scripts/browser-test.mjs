import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataDir = await mkdtemp(path.join(os.tmpdir(), "call-booking-browser-"));
const appModule = await import(
  new URL(`../apps/api/dist/app.js?browser=${Date.now()}`, import.meta.url)
);

const { app } = await appModule.buildApp({
  logger: false,
  config: {
    host: "127.0.0.1",
    port: 0,
    dataDir,
    seedFile: path.join(root, "apps/api/seed/db.seed.json"),
    webDistDir: path.join(root, "apps/web/dist"),
    logLevel: "silent",
  },
});

let browser;

try {
  await app.listen({ host: "127.0.0.1", port: 0 });
  const address = app.server.address();
  assert.ok(address && typeof address === "object", "сервер не сообщил адрес");
  const baseUrl = `http://127.0.0.1:${address.port}`;
  console.log(`Браузерный E2E-сценарий на ${baseUrl}\n`);

  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    locale: "ru-RU",
    timezoneId: "UTC",
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);

  await page.goto(baseUrl, { waitUntil: "domcontentloaded" });
  await page
    .getByRole("heading", { level: 1, name: "Выберите тип звонка и удобное время" })
    .waitFor();

  const chooseMeetingTypeLink = page.getByRole("link", { name: "Выбрать время" }).first();
  await chooseMeetingTypeLink.click();
  await page.waitForURL(/\/book\/[^/]+$/);

  const slotGrid = page.getByRole("group", { name: "Свободные слоты" });
  await slotGrid.waitFor();

  const meetingTypeHeading = page.locator("main h1").first();
  await meetingTypeHeading.waitFor();
  const meetingTypeTitle = (await meetingTypeHeading.textContent())?.trim();
  assert.ok(meetingTypeTitle, "на экране записи нет названия типа звонка");

  const firstSlot = slotGrid.getByRole("button").first();
  const startTime = (await firstSlot.locator("span").nth(0).textContent())?.trim();
  const endLabel = (await firstSlot.locator("span").nth(1).textContent())?.trim();
  assert.ok(startTime && endLabel?.startsWith("до "), "не удалось прочитать границы слота");
  const endTime = endLabel.slice("до ".length).trim();
  const expectedTimeRange = `${startTime}–${endTime}`;

  await firstSlot.click();
  await page.getByRole("button", { name: "Подтвердить запись" }).click();
  await page.waitForURL(/\/booking\/bk-[^/]+$/);
  await page.getByRole("heading", { level: 1, name: "Вы записаны!" }).waitFor();
  await page.getByText(`Запись «${meetingTypeTitle}» создана.`).waitFor();
  await page.getByText(expectedTimeRange, { exact: false }).first().waitFor();

  const bookingId = new URL(page.url()).pathname.split("/").pop();
  assert.ok(bookingId?.startsWith("bk-"), "не удалось определить id созданной записи");
  console.log(
    `✓ Гость подтвердил запись ${bookingId} на «${meetingTypeTitle}» (${expectedTimeRange} МСК)`,
  );

  const ownerLink = page
    .locator("main")
    .getByRole("link", { name: "Кабинет организатора" })
    .first();
  await ownerLink.click();
  await page.waitForURL(/\/owner$/);
  await page.getByRole("tab", { name: "Предстоящие" }).waitFor();

  const ownerBooking = page
    .locator("main li")
    .filter({ hasText: meetingTypeTitle })
    .filter({ hasText: expectedTimeRange });
  await ownerBooking.first().waitFor();
  const ownerBookingText = (await ownerBooking.first().textContent()) ?? "";
  assert.match(ownerBookingText, /МСК/, "в записи организатора не указано московское время");
  console.log(`✓ Запись ${bookingId} видна организатору в предстоящих`);
  console.log("\nБраузерный E2E-сценарий пройден.");
} catch (error) {
  console.error("Браузерный E2E-сценарий провален.");
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  await browser?.close();
  await app.close();
  await rm(dataDir, { recursive: true, force: true });
}
