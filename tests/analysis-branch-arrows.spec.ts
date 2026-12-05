import { expect, test } from '@playwright/test';

test('branch arrows connect the same board squares after flipping twice', async ({ page }) => {
  await page.goto('/analysis');
  await page.getByRole('button', { name: 'Import PGN', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox', { name: 'PGN' }).fill('1. C2=5 h8+7 (1... e7+5) (1... h2+3) *');
  await dialog.getByRole('button', { name: 'Import PGN' }).click();
  await page.getByRole('button', { name: 'C2=5 (h3e3)' }).click();

  const arrows = page.locator('.analyse__board .xiangqi-recommended-arrow');
  await expect(arrows).toHaveCount(3);
  for (let flips = 0; flips <= 2; flips++) {
    if (flips) await page.keyboard.press('f');
    await expect
      .poll(() =>
        arrows.evaluateAll((groups, blackBottom) => {
          const board = document.querySelector('cg-board')!.getBoundingClientRect();
          function center(square: string) {
            const file = square.charCodeAt(0) - 97;
            const rank = Number(square.slice(1)) - 1;
            return [
              board.left + ((0.5 + (blackBottom ? 8 - file : file)) * board.width) / 9,
              board.top + ((0.5 + (blackBottom ? rank : 9 - rank)) * board.height) / 10,
            ];
          }
          const moves = [
            ['h10', 'g8'],
            ['g10', 'e8'],
            ['b10', 'c8'],
          ];
          return Math.max(
            ...groups.map((group, index) => {
              const [shaft, head] = group.querySelectorAll('polygon');
              const a = shaft.points.getItem(0),
                b = shaft.points.getItem(shaft.points.numberOfItems - 1);
              const origin = new DOMPoint((a.x + b.x) / 2, (a.y + b.y) / 2).matrixTransform(
                shaft.getScreenCTM()!,
              );
              const tip = head.points.getItem(1).matrixTransform(head.getScreenCTM()!);
              const [from, to] = moves[index].map(center);
              return Math.max(
                Math.hypot(origin.x - from[0], origin.y - from[1]),
                Math.hypot(tip.x - to[0], tip.y - to[1]),
              );
            }),
          );
        }, flips === 1),
      )
      .toBeLessThan(1);
  }
});
