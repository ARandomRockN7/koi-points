import { existsSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

const PW = 'family-test-password';
const EMAIL = 'reviewer@example.com';

test.describe.configure({ mode: 'serial' });

async function signIn(page: Page, email = EMAIL, entry: 'I am Khoi' | 'I am Observer' = 'I am Observer') {
  await page.goto('/');
  await page.getByRole('button', { name: entry }).click();
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PW);
  await page.getByRole('button', { name: 'Sign in' }).click();
}
async function openWorkspace(page: Page, which: 'Practice' | 'Khoi') {
  const sw = page.locator('button.ws-switch');
  await expect(page.locator('.ws-switch')).toBeVisible();
  if (!(await sw.count())) return;
  const practice = (await sw.innerText()).includes('PRACTICE');
  if ((which === 'Practice') !== practice) await sw.click();
  await expect(page.locator('.ws-switch')).toContainText(which === 'Practice' ? 'PRACTICE' : 'Khoi');
}

async function nav(page: Page, name: string) {
  const main = page.getByRole('navigation', { name: 'Main' });
  const link = main.getByRole('link', { name });
  const more = main.getByRole('button', { name: 'More' });
  await expect(link.or(more).first()).toBeVisible();
  if (await link.isVisible()) {
    await link.click();
    return;
  }
  await more.click();
  await page.getByRole('dialog', { name: 'More' }).getByRole('button', { name }).click();
}
const balance = (page: Page) => page.getByTestId('balance');

async function confirmDialog(page: Page, button: string) {
  const d = page.getByRole('dialog');
  await d.getByRole('checkbox').last().check();
  await d.getByRole('button', { name: button, exact: true }).click();
  await expect(d).toBeHidden();
}

test('first reviewer sets up both workspaces', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'I am Khoi' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'I am Observer' })).toBeVisible();
  await expect(page.getByLabel('Setup code')).toHaveCount(0);
  await expect(page.getByLabel('Version 1.0')).toBeVisible();
  await page.getByRole('button', { name: 'I am Observer' }).click();
  await expect(page.getByRole('button', { name: 'Create an account' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Create account' })).toHaveCount(0);
  await page.getByLabel('Email').fill(EMAIL);
  await page.getByLabel('Password').fill(PW);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByRole('button', { name: 'Load the starting data' }).click();
  await expect(balance(page)).toHaveText('0');
  await expect(page.locator('.habit')).toHaveCount(8);
  await openWorkspace(page, 'Practice');
  await page.getByRole('button', { name: 'Load the starting data' }).click();
  await expect(balance(page)).toHaveText('5,424');
  await expect(page.getByTestId('selected-date')).toContainText('November 18');
});

test('check-in, habit, progress, log and reward review', async ({ page }) => {
  await signIn(page);
  await openWorkspace(page, 'Practice');
  await expect(page.locator('.ws-switch')).toContainText('PRACTICE');

  await page.getByRole('button', { name: 'Mark Reading Missed' }).click();
  await expect(balance(page)).toHaveText('5,404');
  await expect(page.locator('.toast')).toContainText('perfect-day bonus');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(balance(page)).toHaveText('5,424');

  await page.getByRole('button', { name: 'Back to today' }).click();
  await page.getByRole('button', { name: 'Add something' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Habit' }).click();
  const d = page.getByRole('dialog', { name: 'Add a habit' });
  await expect(d.locator('.ws-tag')).toContainText('Practice');
  await d.getByLabel('Name').fill('Piano');
  await d.getByLabel('Points').fill('12');
  await d.getByLabel('What counts').fill('Practice for 15 minutes');
  await d.getByRole('button', { name: 'Add habit' }).click();
  await expect(d).toBeHidden();
  await page.getByRole('button', { name: 'Mark Piano Done' }).click();
  await expect(balance(page)).toHaveText('5,436');

  await page.getByRole('button', { name: 'Next day' }).click();
  await expect(page.getByRole('button', { name: 'Mark Piano Done' })).toBeDisabled();
  await page.getByRole('button', { name: 'Back to today' }).click();

  await nav(page, 'Progress');
  await page.getByRole('button', { name: 'Previous month' }).click();
  await expect(page.getByTestId('period-earned')).toHaveText('1,994');
  await expect(page.getByTestId('period-completion')).toHaveText('77%');
  await expect(page.getByTestId('progress-glance')).toBeVisible();
  await expect(page.getByTestId('progress-charts')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Points' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Habit completion' })).toBeVisible();
  await expect(page.getByTestId('day-streak')).toBeVisible();
  await expect(page.getByTestId('best-streak')).toBeVisible();
  await expect(page.getByTestId('completion-rate')).toBeVisible();
  await expect(page.getByTestId('habit-history')).toBeVisible();
  await expect(page.locator('.top-balance')).toContainText('5,436');
  await page.getByRole('tab', { name: 'Grid' }).click();
  await page
    .getByRole('button', { name: /^Reading, .*Done$/ })
    .first()
    .click();
  await expect(page.getByRole('dialog').locator('.habit')).toContainText('Reading');
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'December meeting' }).click();
  await page.getByRole('tab', { name: 'Year' }).click();
  await expect(page.locator('table.data tbody tr')).toHaveCount(1);
  await page.getByRole('button', { name: 'Exit December meeting' }).click();
  await expect(page.locator('table.data tbody tr')).toHaveCount(12);

  await nav(page, 'Log');
  const first = page.getByTestId('daily-log').locator(':scope > li').first();
  await expect(first).toContainText('Balance 5,436');
  await first.locator('summary').click();
  await expect(first).toContainText('Piano');

  await nav(page, 'Rewards');
  await page.getByRole('button', { name: 'Request Choose dessert' }).click();
  await page.getByRole('button', { name: 'Send request' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(balance(page)).toHaveText('5,436');

  await nav(page, 'Review');
  await page.getByRole('button', { name: 'Review Choose dessert' }).click();
  await expect(page.getByTestId('projected')).toHaveText('5,361');
  await confirmDialog(page, 'Approve');
  await expect(page.locator('.top-balance')).toHaveText('5,361 pts');
  await page.getByRole('button', { name: 'Mark delivered Choose dessert' }).click();
  await confirmDialog(page, 'Mark delivered');
  await page
    .getByRole('button', { name: /^Approve / })
    .first()
    .click();
  await confirmDialog(page, 'Approve');
  await expect(page.locator('.top-balance')).toHaveText('5,376 pts');

  await page.reload();
  await expect(page.locator('.top-balance')).toHaveText('5,376 pts');
});

test('failed save can be retried once', async ({ page }) => {
  await signIn(page);
  await openWorkspace(page, 'Khoi');
  let fail = true;
  await page.route('**/command', (r) => (fail ? ((fail = false), r.abort()) : r.continue()));
  await page.getByRole('button', { name: 'Mark Reading Done' }).click();
  await expect(page.locator('.toast.error')).toContainText('Not saved');
  await page.getByRole('button', { name: 'Retry' }).last().click();
  await expect(balance(page)).toHaveText('10');
});

test('backup, restore and import preview', async ({ page }) => {
  await signIn(page);
  await openWorkspace(page, 'Practice');
  await nav(page, 'Review');
  await page.getByRole('tab', { name: 'Settings' }).click();
  await expect(page.getByRole('heading', { name: 'TickTick' })).toHaveCount(0);
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download backup' }).click();
  const file = await (await dl).path();
  await page.getByRole('button', { name: 'Reset practice workspace' }).click();
  await confirmDialog(page, 'Reset practice');
  await expect(page.locator('.top-balance')).toHaveText('5,424 pts');
  await page.getByLabel('Restore from a backup').setInputFiles(file);
  await confirmDialog(page, 'Restore backup');
  await expect(page.locator('.top-balance')).toHaveText('5,376 pts');
  const dir = process.env.KHOI_HANDOFF_DIR ?? '..';
  const handoff = existsSync(`${dir}/practice.json`) ? `${dir}/..` : dir;
  await page.getByLabel('Import a V6 workbook or snapshot').setInputFiles(`${handoff}/data/practice.json`);
  await expect(page.getByRole('dialog')).toContainText('practice.json');
  await page.getByRole('button', { name: 'Close' }).click();
  const xlsx = `${handoff}/workbooks/Khoi_Point_System_V6_Practice.xlsx`;
  if (existsSync(xlsx)) {
    await page.getByLabel('Import a V6 workbook or snapshot').setInputFiles(xlsx);
    await expect(page.getByRole('dialog')).toContainText('Khoi_Point_System_V6_Practice.xlsx', {
      timeout: 15000,
    });
    await expect(page.getByRole('dialog')).toContainText('13,260');
    await page.getByRole('button', { name: 'Close' }).click();
  }
});

test('viewer is read-only', async ({ page, browser }) => {
  const ctx = await browser.newContext();
  const v = await ctx.newPage();
  await signIn(v, 'dad@example.com');
  await openWorkspace(v, 'Practice');
  await expect(v.locator('.readonly-note')).toBeVisible();
  await expect(v.locator('.mark')).toHaveCount(0);
  await expect(v.getByRole('button', { name: 'Add something' })).toHaveCount(0);
  await nav(v, 'Log');
  await expect(v.getByTestId('daily-log')).toBeVisible();
  await nav(v, 'Review');
  await expect(v.getByText('People')).toHaveCount(0);
  await ctx.close();
});

test('Khoi signs in and can log a habit', async ({ page }) => {
  await signIn(page, 'khoi@example.com', 'I am Khoi');
  await expect(page.locator('main h1')).toBeVisible();
  await expect(
    page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Today' }),
  ).toBeVisible();
  await expect(page.getByText('Choose a workspace')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Open Khoi' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Open Practice' })).toHaveCount(0);
  await expect(page.locator('.habit').first()).toBeVisible();
  await page.getByRole('button', { name: 'Add something' }).click();
  const khoiAdd = page.getByRole('dialog');
  await expect(khoiAdd.getByRole('button', { name: 'Habit' })).toHaveCount(0);
  await expect(khoiAdd.getByRole('button', { name: 'Request a reward' })).toBeVisible();
  await page.keyboard.press('Escape');
});

for (const [w, h] of [
  [320, 640],
  [768, 1024],
  [1440, 900],
]) {
  test(`layout fits ${w}px`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await signIn(page);
    for (const ws of ['Practice', 'Khoi'] as const) {
      await openWorkspace(page, ws);
      for (const view of ['Today', 'Progress', 'Log', 'Plans', 'Rewards', 'Review']) {
        await nav(page, view);
        await expect(page.locator('main h1')).toBeVisible();
        if (view === 'Today') {
          const firstDay = page.locator('.week-strip .strip-day').first();
          await expect(firstDay).toHaveAttribute('aria-label', /^Monday,/);
        }
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(overflow, `${ws} ${view}`).toBeLessThanOrEqual(0);
        for (const zoom of ['1.25', '0.8']) {
          await page.evaluate((z) => {
            document.documentElement.style.zoom = z;
          }, zoom);
          const zoomed = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
          expect(zoomed, `${ws} ${view} zoom ${zoom}`).toBeLessThanOrEqual(1);
        }
        await page.evaluate(() => {
          document.documentElement.style.zoom = '';
        });
        if (w <= 760) {
          const card = page.locator('.habit-list, .reward, .panel, .log-day, .calendar').first();
          if (await card.count()) {
            const box = (await card.boundingBox())!;
            expect(box.x, `${ws} ${view} left inset`).toBeGreaterThanOrEqual(14);
            expect(box.x, `${ws} ${view} left inset`).toBeLessThanOrEqual(20);
            expect(w - (box.x + box.width), `${ws} ${view} right inset`).toBeGreaterThanOrEqual(14);
            expect(w - (box.x + box.width), `${ws} ${view} right inset`).toBeLessThanOrEqual(20);
          }
        }
      }
      await nav(page, 'Progress');
      const yearTab = page.getByRole('tab', { name: 'Year' });
      if (await yearTab.count()) {
        await yearTab.click();
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
        ).toBeLessThanOrEqual(0);
        await page.getByRole('tab', { name: 'Month' }).click();
        await page.getByRole('tab', { name: 'Grid' }).click();
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
        ).toBeLessThanOrEqual(0);
        await page.getByRole('tab', { name: 'Calendar' }).click();
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
        ).toBeLessThanOrEqual(0);
        await page.getByRole('tab', { name: 'Week' }).click();
        await expect(page.locator('.week-grid')).toBeVisible();
        await expect(page.getByTestId('progress-charts')).toBeVisible();
        await expect(page.getByTestId('habit-history')).toBeVisible();
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
        ).toBeLessThanOrEqual(0);
        expect(
          await page
            .locator('.trend-chart')
            .evaluateAll((els) => els.every((el) => el.scrollWidth - el.clientWidth <= 1)),
        ).toBe(true);
        await page.getByRole('tab', { name: 'Month' }).click();
        await page.locator('.period-label').click();
        await page.getByLabel('Year', { exact: true }).fill('2031');
        await page.getByLabel('Year', { exact: true }).press('Enter');
      } else {
        await expect(page.getByText(/Tracking starts/)).toBeVisible();
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
        ).toBeLessThanOrEqual(0);
      }
      await nav(page, 'Today');
      const last = page.locator('.habit').last();
      await last.scrollIntoViewIfNeeded();
      await expect(last).toBeInViewport();
      const version = page.getByLabel(/^Version /);
      await expect(version).toHaveCount(1);
      await version.scrollIntoViewIfNeeded();
      const vb = (await version.boundingBox())!;
      if (w <= 760) {
        const nb = (await page.getByRole('navigation', { name: 'Main' }).boundingBox())!;
        expect(vb.y + vb.height).toBeLessThanOrEqual(nb.y);
        const add = page.getByRole('button', { name: 'Add something' });
        const qb = (await add.boundingBox())!;
        expect(await page.locator('.topbar').getByRole('button', { name: 'Add something' }).count()).toBe(0);
        expect(qb.y + qb.height).toBeLessThanOrEqual(nb.y);
        expect(w - (qb.x + qb.width)).toBeGreaterThanOrEqual(12);
        expect(w - (qb.x + qb.width)).toBeLessThanOrEqual(24);
        expect(qb.width).toBeGreaterThanOrEqual(44);
        expect(qb.height).toBeGreaterThanOrEqual(44);
        expect(vb.y + vb.height).toBeLessThanOrEqual(nb.y);
        const overlaps = async (target: {
          boundingBox: () => Promise<{ x: number; y: number; width: number; height: number } | null>;
        }) => {
          const box = await target.boundingBox();
          if (!box) return false;
          return !(
            box.x + box.width <= qb.x ||
            qb.x + qb.width <= box.x ||
            box.y + box.height <= qb.y ||
            qb.y + qb.height <= box.y
          );
        };
        const checks = page.locator('.habit .mark.done');
        for (let i = 0; i < (await checks.count()); i++) {
          const check = checks.nth(i);
          await check.scrollIntoViewIfNeeded();
          expect(await overlaps(check), `${ws} habit check ${i}`).toBe(false);
        }
        await nav(page, 'Rewards');
        const lastReward = page.locator('.reward').last();
        if (await lastReward.count()) {
          await lastReward.scrollIntoViewIfNeeded();
          const rewardBox = (await lastReward.boundingBox())!;
          const bar = (await page.getByRole('navigation', { name: 'Main' }).boundingBox())!;
          expect(rewardBox.y + rewardBox.height, `${ws} last reward clears the bar`).toBeLessThanOrEqual(
            bar.y,
          );
        }
        const requests = page.getByRole('button', { name: /^Request / });
        for (let i = 0; i < (await requests.count()); i++) {
          const request = requests.nth(i);
          await request.scrollIntoViewIfNeeded();
          expect(await overlaps(request), `${ws} reward request ${i}`).toBe(false);
        }
        await nav(page, 'Log');
        const logDate = page.locator('.log-date strong').first();
        await expect(logDate).toBeVisible();
        const dateBox = (await logDate.boundingBox())!;
        expect(dateBox.height, `${ws} log date stays on one line`).toBeLessThan(28);
        const points = page.locator('.log-entries li > span:last-child');
        for (let i = 0; i < Math.min(await points.count(), 12); i++) {
          const point = points.nth(i);
          await point.scrollIntoViewIfNeeded();
          expect(await overlaps(point), `${ws} log points ${i}`).toBe(false);
        }
        await nav(page, 'Progress');
        const days = page.locator('.cal-day');
        for (let i = 0; i < (await days.count()); i++) {
          const day = days.nth(i);
          await day.scrollIntoViewIfNeeded();
          expect(await overlaps(day), `${ws} calendar day ${i}`).toBe(false);
        }
        await nav(page, 'Today');
      }
      await page.locator('.ws-switch').click();
    }
  });
}

test('quick add, version history and focus', async ({ page }) => {
  await signIn(page);
  await openWorkspace(page, 'Khoi');
  await nav(page, 'Rewards');
  await page.getByRole('link', { name: 'Skip to content' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#main')).toBeFocused();
  expect(page.url()).toContain('#rewards');

  const add = page.getByRole('button', { name: 'Add something' });
  const d = page.getByRole('dialog');
  await add.click();
  await d.getByRole('button', { name: 'Reward' }).click();
  await d.getByLabel('Name').fill('Park trip');
  await d.getByLabel('Cost in points').fill('40');
  // The first save reaches the server but its response is lost.
  let drop = true;
  await page.route('**/command', async (r) => {
    if (!drop) return r.continue();
    drop = false;
    await r.fetch();
    await r.abort();
  });
  await d.getByRole('button', { name: 'Save reward' }).click();
  await expect(d.locator('.alert.error').first()).toBeVisible();
  await d.getByRole('button', { name: 'Save reward' }).click();
  await expect(d).toBeHidden();
  await expect(page.locator('.reward', { hasText: 'Park trip' })).toHaveCount(1);
  await expect(add).toBeFocused();

  await add.click();
  await d.getByRole('button', { name: 'Bonus task' }).click();
  await d.getByLabel('Name').fill('Tidy desk');
  await d.getByLabel('Points').fill('8');
  await d.getByRole('button', { name: 'Add task' }).click();
  await expect(d).toBeHidden();
  await nav(page, 'Review');
  await page.getByRole('tab', { name: 'Bonus tasks' }).click();
  const task = page.locator('.purchase', { hasText: 'Tidy desk' });
  await task.getByRole('button', { name: 'Mark done' }).click();
  await task.getByRole('button', { name: 'Back to in progress' }).click();
  await expect(task.locator('.status')).toContainText('In progress');
  await task.getByText('History').click();
  await expect(task.locator('.timeline li')).toHaveCount(3);

  await add.click();
  await d.getByRole('button', { name: 'Habit' }).click();
  await expect(d).toContainText('Add a habit');
  await expect(d.getByLabel('Name')).toBeVisible();
  await expect(d.getByLabel('Points')).toBeVisible();
  await expect(d.getByRole('button', { name: 'Add habit' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(add).toBeFocused();

  await expect(page.getByLabel('Version 1.0')).toBeVisible();
  await expect(page.getByRole('button', { name: /see what’s new/ })).toHaveCount(0);
});

test('undo works above an open dialog', async ({ page }) => {
  await signIn(page);
  await openWorkspace(page, 'Practice');
  await nav(page, 'Progress');
  await page.getByRole('button', { name: 'Previous month' }).click();
  await page.getByRole('tab', { name: 'Grid' }).click();
  await page
    .getByRole('button', { name: /^Reading, .*Done$/ })
    .first()
    .click();
  const d = page.getByRole('dialog');
  await d.getByRole('button', { name: 'Mark Reading Missed' }).click();
  await d.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('.top-balance')).toHaveText('5,376 pts');
});

test('dark mode follows the device and remembers a choice', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await signIn(page);
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await openWorkspace(page, 'Practice');
  const toggle = page.getByRole('button', { name: 'Dark mode' });
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Add something' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Habit' }).click();
  const lum = (sel: string) =>
    page
      .locator(sel)
      .first()
      .evaluate((el) => {
        const [r, g, b] = getComputedStyle(el).backgroundColor.match(/\d+/g)!.map(Number);
        return (r + g + b) / 3;
      });
  expect(await lum('dialog')).toBeLessThan(60);
  expect(await lum('dialog input')).toBeLessThan(60);
  await page.keyboard.press('Escape');
  await toggle.click();
  await expect(html).toHaveAttribute('data-theme', 'light');
  await page.reload();
  await expect(html).toHaveAttribute('data-theme', 'light');
  await page.getByRole('button', { name: 'Your account' }).click();
  await page.getByLabel('Appearance').selectOption('system');
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Your account' }).click();
  await expect(page.getByRole('radio', { name: 'Classic' })).toHaveAttribute('aria-checked', 'true');
  const classicSwatch = page.getByRole('radio', { name: 'Classic' });
  const swatchBox = await classicSwatch.boundingBox();
  expect(swatchBox?.width).toBeGreaterThanOrEqual(44);
  expect(swatchBox?.height).toBeGreaterThanOrEqual(44);
  await classicSwatch.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('radio', { name: 'Pond' })).toHaveAttribute('aria-checked', 'true');
  await expect(html).toHaveAttribute('data-palette', 'pond');
  await page.getByRole('radio', { name: 'Honey' }).click();
  await expect(html).toHaveAttribute('data-palette', 'honey');
  await page.reload();
  await expect(html).toHaveAttribute('data-palette', 'honey');
  await page.getByRole('button', { name: 'Your account' }).click();
  await expect(page.getByRole('radio', { name: 'Honey' })).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('radio', { name: 'Classic' }).click();
  await expect(html).not.toHaveAttribute('data-palette', 'honey');
  await page.keyboard.press('Escape');

  for (const width of [320, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    for (const view of ['Today', 'Progress', 'Log', 'Plans', 'Rewards', 'Review']) {
      await nav(page, view);
      await expect(page.locator('main h1')).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
        `dark ${view} ${width}`,
      ).toBeLessThanOrEqual(0);
    }
  }
  await nav(page, 'Progress');
  await page.getByRole('tab', { name: 'Grid' }).click();
  expect(await lum('.cell.unmarked')).toBeLessThan(60);
  await page.getByRole('tab', { name: 'Year' }).click();
  const bar = page
    .locator('.chart-col')
    .filter({ has: page.locator('.chart-val:not(:empty)') })
    .first();
  await bar.hover();
  expect(await bar.locator('.chart-bar').evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(
    'rgb(143, 227, 218)',
  );
});

test('habit menu, log search and reward history', async ({ page }) => {
  await signIn(page);
  await openWorkspace(page, 'Practice');
  const d = page.getByRole('dialog');
  await page.getByRole('button', { name: 'More for Reading' }).click();
  await d.getByRole('button', { name: 'Add note for Reading' }).click();
  await page.getByLabel('Note for Reading').fill('Finished a chapter');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('.habit', { hasText: 'Finished a chapter' })).toBeVisible();
  await page.getByRole('button', { name: 'More for Reading' }).click();
  await d.getByRole('button', { name: 'See progress for this habit' }).click();
  await expect(d.getByRole('heading', { name: 'Reading' })).toBeVisible();
  await expect(d.locator('.cal-habit').first()).toBeVisible();
  await page.keyboard.press('Escape');

  await page.locator('.top-balance').click();
  await expect(d).toContainText('Lifetime earned');
  await page.keyboard.press('Escape');

  await nav(page, 'Log');
  await page.getByRole('button', { name: 'Rewards', exact: true }).click();
  await page.getByLabel('Search the log').fill('Choose dessert');
  const log = page.getByTestId('daily-log');
  await expect(log).toContainText('Full-day total');
  await log.locator('.log-label button').first().click();
  await expect(page.getByRole('tab', { name: /My rewards/ })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.purchase.focused')).toContainText('Choose dessert');

  await page.getByRole('tab', { name: 'Catalog' }).click();
  await page.getByRole('button', { name: 'Request Choose dessert' }).click();
  await page.getByRole('button', { name: 'Send request' }).click();
  await nav(page, 'Review');
  await page.getByRole('button', { name: 'Decline Choose dessert' }).click();
  await confirmDialog(page, 'Decline');
  await expect(page.getByRole('button', { name: 'Decline Choose dessert' })).toHaveCount(0);
});

test('TickTick settings use the integration API', async ({ page }) => {
  const status: any = {
    connected: false,
    needsReconnect: false,
    connectedBy: null,
    connectedAt: null,
    expiresAt: null,
    lastSyncAt: null,
    lastError: null,
    settings: null,
    links: [],
    flags: [],
    recent: [],
  };
  const calls: Record<string, any> = {};
  await page.route('**/api/workspaces', async (r) => {
    const res = await r.fetch();
    await r.fulfill({ json: { ...(await res.json()), integrations: ['ticktick'] } });
  });
  await page.route('**/integrations/ticktick**', async (r) => {
    const action = r.request().url().split('/ticktick')[1].replace('/', '');
    const body = r.request().postDataJSON();
    calls[action] = body;
    if (!action) return r.fulfill({ json: status });
    if (action === 'connect') return r.fulfill({ json: { url: '/?ticktick=connected#family' } });
    if (action === 'lists') return r.fulfill({ json: { lists: [{ id: 'L1', name: 'School' }] } });
    if (action === 'candidates')
      return r.fulfill({
        json: { tasks: [{ id: 'T1', listId: 'L1', title: 'Science fair', dueDate: null }] },
      });
    if (action === 'sync' && body.auto)
      return r.fulfill({ json: { result: { skipped: true, message: '' } } });
    if (action === 'configure')
      status.settings = {
        enabled: true,
        habitId: body.habitId,
        lists: [{ id: 'L1', name: 'School' }],
        startDate: body.startDate,
      };
    if (action === 'link')
      status.links.push({
        id: 'T1',
        title: 'Science fair',
        dueDate: null,
        status: 'open',
        bonusName: body.name,
        bonusStatus: 'Not started',
      });
    await r.fulfill({ json: { result: { message: `${action} ok` }, status } });
  });
  await signIn(page);
  await openWorkspace(page, 'Khoi');
  await nav(page, 'Review');
  await page.getByRole('tab', { name: 'Settings' }).click();
  const connect = page.getByRole('button', { name: 'Connect TickTick' });
  await expect(connect).toBeVisible();
  page.once('request', () => Object.assign(status, { connected: true, connectedBy: 'Reviewer' }));
  await connect.click();
  await expect(page.locator('.toast')).toContainText('TickTick is connected.');
  expect(page.url()).not.toContain('ticktick=');
  const d = page.getByRole('dialog');
  await page.getByRole('button', { name: 'Set up syncing' }).click();
  await d.getByLabel('School').check();
  await d.getByLabel('Daily habit').selectOption('G001');
  await d.getByRole('button', { name: 'Save and turn on' }).click();
  await expect(d).toBeHidden();
  expect(calls.configure).toMatchObject({ listIds: ['L1'], habitId: 'G001', enabled: true });
  await page.getByRole('button', { name: 'Sync now' }).click();
  await expect(page.locator('.toast')).toContainText('sync ok');
  await page.getByRole('button', { name: 'Link a bonus task' }).click();
  await d.getByLabel('TickTick task').selectOption('T1');
  await expect(d.getByLabel('Bonus task name')).toHaveValue('Science fair');
  await d.getByLabel('Points').fill('20');
  await d.getByRole('button', { name: 'Create bonus task' }).click();
  await expect(d).toBeHidden();
  expect(calls.link).toMatchObject({ listId: 'L1', taskId: 'T1', points: 20 });
  await expect(page.getByText('Linked bonus tasks')).toBeVisible();
});

test('toast Retry finishes the dialog without duplicates', async ({ page }) => {
  await signIn(page);
  await openWorkspace(page, 'Khoi');
  const d = page.getByRole('dialog');
  await page.getByRole('button', { name: 'Add something' }).click();
  await d.getByRole('button', { name: 'Bonus task' }).click();
  await d.getByLabel('Name').fill('Water plants');
  await d.getByLabel('Points').fill('5');

  await d.getByText('More options').click();
  await d.getByLabel('Date').fill('');
  await d.getByText('More options').click();
  await d.getByRole('button', { name: 'Add task' }).click();
  await expect(d.locator('details.more-options')).toHaveAttribute('open', '');
  await expect(d.getByLabel('Date')).toBeVisible();
  await d.getByLabel('Date').fill('2026-12-05');

  let drop = true;
  const ids: string[] = [];
  await page.route('**/command', async (r) => {
    ids.push(r.request().postDataJSON().requestId);
    if (!drop) return r.continue();
    drop = false;
    await r.fetch();
    await r.abort();
  });
  await d.getByRole('button', { name: 'Add task' }).click();
  await d.locator('.toast.error').getByRole('button', { name: 'Retry' }).click();
  await expect(d).toBeHidden();
  expect(ids).toHaveLength(2);
  expect(ids[1]).toBe(ids[0]);
  await nav(page, 'Review');
  await page.getByRole('tab', { name: 'Bonus tasks' }).click();
  await expect(page.locator('.purchase', { hasText: 'Water plants' })).toHaveCount(1);
});

test('plans, timelines and core tasks are shared', async ({ page }) => {
  await signIn(page);
  await openWorkspace(page, 'Khoi');
  await nav(page, 'Plans');
  await expect(page.getByRole('heading', { name: 'Plans' })).toBeVisible();
  await page.getByRole('button', { name: 'Add goal' }).click();
  await page.getByRole('dialog').getByLabel('Name').fill('Finish the feeder');
  await page.getByRole('dialog').getByRole('button', { name: 'Add goal' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.getByText('Finish the feeder', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Add project' }).click();
  await page.getByRole('dialog').getByLabel('Name').fill('Bird feeder');
  await page.getByRole('dialog').getByRole('button', { name: 'Add project' }).click();
  await expect(page.getByText('Bird feeder', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Add core task' }).click();
  await page.getByRole('dialog').getByLabel('Name').fill('Journal');
  await page.getByRole('dialog').getByLabel('What counts').fill('Write the day');
  await page.getByRole('dialog').getByRole('button', { name: 'Add core task' }).click();
  await expect(page.getByText('Journal', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('button', { name: 'I am Khoi' })).toBeVisible();
  await signIn(page, 'khoi@example.com', 'I am Khoi');
  await openWorkspace(page, 'Khoi');
  await nav(page, 'Plans');
  await expect(page.getByText('Finish the feeder', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add goal' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Add project' })).toBeVisible();
  await page.getByLabel('What happened').fill('Cut the first piece.');
  await page.getByRole('button', { name: 'Save today’s check' }).click();
  await expect(page.getByText('Cut the first piece.', { exact: true })).toBeVisible();
  await nav(page, 'Today');
  await page.getByRole('button', { name: 'Back to today' }).click();
  await expect(page.getByRole('heading', { name: 'Core tasks' })).toBeVisible();
  await expect(page.getByText('Points stay on hold until each one is done.')).toBeVisible();
  await page.getByRole('button', { name: 'Mark Journal done' }).click();
  await expect(page.getByRole('button', { name: 'Journal done' })).toBeVisible();
});

test('a check-in waits for another save and Missed is labelled on phones', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await openWorkspace(page, 'Khoi');
  const missed = page.getByRole('button', { name: 'Mark Reading Missed' });
  await expect(missed).toBeVisible();
  await expect(missed).toHaveAttribute('aria-label', 'Mark Reading Missed');

  await page.locator('.bonus-row summary').click();
  let release = () => {};
  const held = new Promise<void>((r) => (release = r));
  await page.route('**/command', async (r) => {
    if (r.request().postDataJSON().type === 'task.progress') await held;
    await r.continue();
  });
  const task = page.locator('.task-mini', { hasText: 'Water plants' });
  await task.getByRole('button', { name: 'I did it' }).click();
  await expect(task.getByRole('button')).toBeDisabled();
  await missed.click();
  release();
  await expect(missed).toHaveAttribute('aria-pressed', 'true');
  await expect(task.getByRole('button', { name: 'Not done yet' })).toBeVisible();
  await expect(page.locator('.row-error')).toHaveCount(0);
});

test('a purchase with an unreadable approval date asks for repair', async ({ page }) => {
  await page.route('**/workspaces/practice/state', async (r) => {
    const headers = { ...r.request().headers(), 'x-khoi-accept': 'json' };
    const s = await (await r.fetch({ headers })).json();
    const p = s.data.purchases.find((x: any) => x.status === 'Approved');
    p.approvalDate = 'invalid';
    await r.fulfill({ json: s });
  });
  await signIn(page);
  await openWorkspace(page, 'Practice');
  await nav(page, 'Review');
  await page
    .getByRole('button', { name: /^Mark delivered / })
    .first()
    .click();
  await expect(page.getByRole('dialog')).toContainText('Repair this record before continuing');
  await page.keyboard.press('Escape');
  await expect(page.locator('main h1')).toBeVisible();
});

test('TickTick problems show in Review and setting changes start today', async ({ page }) => {
  const status: any = {
    connected: true,
    needsReconnect: true,
    connectedBy: 'Reviewer',
    connectedAt: '2026-11-01T00:00:00Z',
    expiresAt: null,
    lastSyncAt: null,
    lastError: null,
    settings: {
      enabled: true,
      habitId: 'G001',
      lists: [{ id: 'L1', name: 'School' }],
      startDate: '2026-12-01',
    },
    links: [],
    flags: [{ id: 'T9', title: 'Quiz', flag: 'Reopened in TickTick', day: '2026-12-04' }],
    recent: [],
  };
  let failing = false;
  let configured: any;
  await page.route('**/api/workspaces', async (r) => {
    const res = await r.fetch();
    await r.fulfill({ json: { ...(await res.json()), integrations: ['ticktick'] } });
  });
  await page.route('**/integrations/ticktick**', async (r) => {
    const action = r.request().url().split('/ticktick')[1].replace('/', '');
    const body = r.request().postDataJSON();
    if (!action) return r.fulfill({ json: status });
    if (action === 'lists')
      return r.fulfill({
        json: {
          lists: [
            { id: 'L1', name: 'School' },
            { id: 'L2', name: 'Math' },
          ],
        },
      });
    if (action === 'sync')
      return failing
        ? r.fulfill({ status: 502, json: { error: 'TickTick is down.', code: 'integration' } })
        : r.fulfill({ json: { result: { skipped: true, message: '' } } });
    if (action === 'dismiss') status.flags = [];
    if (action === 'configure') configured = body;
    await r.fulfill({ json: { result: { message: `${action} ok` }, status } });
  });
  await signIn(page);
  await openWorkspace(page, 'Khoi');
  await expect(page.locator('.toast.error')).toContainText('TickTick access has expired');
  const badge = page
    .getByRole('navigation', { name: 'Main' })
    .locator('.badge [aria-hidden]')
    .locator('visible=true');
  const before = Number(await badge.textContent());
  await nav(page, 'Review');
  const needs = page.locator('.needs-you');
  await expect(needs).toContainText('TickTick access has expired');
  await expect(needs).toContainText('Quiz: Reopened in TickTick');
  await needs.getByRole('button', { name: 'Dismiss' }).click();
  await expect(needs).not.toContainText('Quiz');
  await expect(badge).toHaveText(String(before - 1));
  await needs.getByRole('button', { name: 'Open TickTick settings' }).click();
  await expect(page.getByRole('button', { name: 'Reconnect TickTick' })).toBeVisible();

  status.needsReconnect = false;
  failing = true;
  await page.reload();
  await expect(page.locator('.toast.error')).toContainText('TickTick sync failed. TickTick is down.');
  failing = false;
  await page.getByRole('button', { name: 'Edit sync settings' }).click();
  const d = page.getByRole('dialog');
  await d.getByRole('checkbox', { name: 'Math' }).check();
  await expect(d).toContainText('Math will count tasks finished from');
  await expect(d.getByLabel('Start date')).toHaveValue('2026-12-01');
  await d.getByLabel('Daily habit').selectOption('G002');
  await expect(d.getByLabel('Start date')).toHaveValue('2026-12-05');
  await expect(d).toContainText('A different daily habit only counts tasks finished from');
  await d.getByRole('button', { name: 'Save and turn on' }).click();
  await expect(d).toBeHidden();
  expect(configured).toMatchObject({ habitId: 'G002', startDate: '2026-12-05', listIds: ['L1', 'L2'] });
});

test('reviewer can adjust points and the learner cannot', async ({ page, browser }) => {
  const observer = await browser.newPage();
  await signIn(observer, 'reviewer@example.com', 'I am Observer');
  await openWorkspace(observer, 'Khoi');
  await nav(observer, 'Log');
  await expect(observer.getByRole('button', { name: 'Adjust points' })).toBeVisible();
  await observer.getByRole('button', { name: 'Adjust points' }).click();
  const add = observer.getByRole('dialog', { name: 'Adjust points' });
  await add.getByLabel('Points').fill('12');
  await add.getByRole('button', { name: 'Save points' }).click();
  await expect(add.getByRole('alert')).toContainText('A reason is required.');
  await add.getByLabel('Reason').fill('Helped set the table');
  await add.getByRole('button', { name: 'Save points' }).click();
  await expect(add).toBeHidden();
  await expect(observer.getByTestId('daily-log')).toContainText('Points added');
  await expect(observer.getByTestId('daily-log')).toContainText('Helped set the table');
  await expect(observer.getByTestId('daily-log')).toContainText('Reviewer');

  await observer.getByRole('button', { name: 'Adjust points' }).click();
  const sub = observer.getByRole('dialog', { name: 'Adjust points' });
  await sub.getByRole('button', { name: 'Subtract points' }).click();
  await sub.getByLabel('Points').fill('4');
  await sub.getByLabel('Reason').fill('Missed expectation');
  await sub.getByRole('button', { name: 'Review subtraction' }).click();
  await expect(sub).toContainText('Subtract 4 points?');
  await sub.getByRole('button', { name: 'Confirm subtraction' }).click();
  await expect(sub).toBeHidden();
  await expect(observer.getByTestId('daily-log')).toContainText('Points removed');
  await expect(observer.getByTestId('daily-log')).toContainText('Missed expectation');

  await signIn(page, 'khoi@example.com', 'I am Khoi');
  await openWorkspace(page, 'Khoi');
  await nav(page, 'Log');
  await expect(page.getByRole('button', { name: 'Adjust points' })).toHaveCount(0);
  await expect(page.getByTestId('daily-log')).toContainText('Helped set the table');
  await expect(page.getByTestId('daily-log')).toContainText('Missed expectation');
  await expect(page.getByTestId('daily-log')).toContainText('Reviewer');
  await observer.close();
});

test('success sound plays on completion and can be turned off', async ({ page }) => {
  await signIn(page, 'khoi@example.com', 'I am Khoi');
  await page.evaluate(() => localStorage.removeItem('khoi:sound'));
  await page.getByRole('button', { name: 'Mark Reading Done' }).click();
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.sound)).toBe('played');

  await page.evaluate(() => {
    document.documentElement.dataset.sound = '';
  });
  await page.getByRole('button', { name: 'Mark Math practice Missed' }).click();
  await expect(page.locator('.toast')).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.sound || '')).toBe('');

  await page.getByRole('button', { name: 'Your account' }).click();
  const sound = page.getByLabel('Success sound');
  await expect(page.getByText('Success sound', { exact: true })).toBeVisible();
  await expect(sound).toHaveValue('on');
  await sound.focus();
  await expect(sound).toBeFocused();
  const box = await sound.boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  await sound.selectOption('off');
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    document.documentElement.dataset.sound = '';
  });
  await page.getByRole('button', { name: 'Mark Math practice Done' }).click();
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.sound)).toBe('skipped');
});

test('reduced motion still shows Done and can play the success sound', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signIn(page, 'khoi@example.com', 'I am Khoi');
  await page.evaluate(() => localStorage.removeItem('khoi:sound'));
  await page.getByRole('button', { name: 'Mark Coding practice Done' }).click();
  await expect(page.getByRole('button', { name: 'Mark Coding practice Done' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.locator('.toast')).toContainText('Coding practice marked Done');
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.sound)).toBe('played');
});
