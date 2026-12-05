import { expect, test } from '@playwright/test';

for (const [source, pgn, duration] of [
  [
    'remaining clocks',
    '[TimeControl "300+2"]\n\n1. C2=5 {[%clk 0:04:59]} h8+7 {[%clk 0:04:58]} 2. H2+3 {[%clk 0:04:55]} *',
    '00:13.00',
  ],
  ['elapsed times', '1. C2=5 {[%emt 0:00:01.50]} h8+7 {[%emt 0:00:02]} *', '00:03.50'],
]) {
  test(`Move times displays ${source} from a PGN`, async ({ page }) => {
    await page.goto('/analysis');
    const tab = page.getByRole('button', { name: 'Move times', exact: true });
    await expect(tab).toHaveCount(0);
    await page.getByRole('button', { name: 'Import PGN', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('textbox', { name: 'PGN' }).fill(pgn);
    await dialog.getByRole('button', { name: 'Import PGN' }).click();
    await tab.click();
    await expect(page.locator('.game-duration')).toContainText(duration);
    await page.getByRole('button', { name: 'Computer analysis', exact: true }).click();
    await expect(page.locator('.move-times-chart')).toHaveCount(0);
    await tab.click();
    await expect(page.locator('.game-duration')).toContainText(duration);
  });
}
