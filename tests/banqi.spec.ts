import { expect, test, type Page } from '@playwright/test';

test.use({ hasTouch: true });

async function enableEngine(page: Page) {
  await expect(page.locator('.xiangqi-engine__name')).toContainText('BanqiFish');
  const enabled = page.locator('#xiangqi-engine-enabled');
  if (!(await enabled.isChecked())) await enabled.evaluate(input => (input as HTMLInputElement).click());
  await expect(page.locator('#xiangqi-engine-status')).toContainText('Search complete');
}

test.describe('live Banqi input', () => {
  // The round serves a static game summary to headless crawler user agents.
  test.use({
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Safari/537.36',
  });
  for (const input of ['mouse', 'touch'] as const) {
    test(`a ${input} flip in a live game reveals the disc without selecting it`, async ({
      page,
      baseURL,
    }) => {
      await page.goto('/?variant=banqi');
      const response = await page.request.post('/setup/ai', {
        headers: { Origin: baseURL!, Accept: 'text/html', 'X-Requested-With': 'XMLHttpRequest' },
        form: {
          variant: '1',
          gameVariant: 'banqi',
          timeMode: '0',
          time: '10',
          increment: '0',
          days: '2',
          level: '1',
          color: 'white',
        },
        maxRedirects: 0,
      });
      expect([302, 303]).toContain(response.status());
      await page.goto(response.headers().location);
      const board = page.locator('.banqi-frame cg-board');
      const covered = board.locator('> piece._-piece:not(.ghost)');
      await expect(covered).toHaveCount(32);
      const motion = await board.evaluateHandle(el => {
        const seen = { reveal: false, selection: false };
        const observer = new MutationObserver(() => {
          seen.reveal ||= !!el.querySelector('.jieqi-reveal-stack');
          seen.selection ||= !!el.querySelector('.xiangqi-lift-origin, .xiangqi-motion-held, piece.dragging');
        });
        observer.observe(el, {
          subtree: true,
          childList: true,
          attributes: true,
          attributeFilter: ['class'],
        });
        return seen;
      });
      const flip = async () => {
        const bounds = (await covered.first().boundingBox())!;
        const x = bounds.x + bounds.width / 2,
          y = bounds.y + bounds.height / 2;
        if (input === 'touch') await page.touchscreen.tap(x, y);
        else await page.mouse.click(x, y);
      };
      await flip();
      // The opponent has no revealed piece to move on its first turn, so it must flip too.
      await expect(covered).toHaveCount(30, { timeout: 15000 });
      expect(await motion.jsonValue()).toEqual({ reveal: true, selection: false });
      await flip();
      await expect.poll(() => covered.count()).toBeLessThan(30);
      expect((await motion.jsonValue()).selection).toBe(false);
      if (input === 'mouse') {
        const result = await observeMateCue(page);
        await page.getByTitle('Resign', { exact: true }).first().click();
        const confirm = page.locator('.act-confirm button.yes');
        if (await confirm.isVisible()) await confirm.click();
        await expect(page.locator('.xiangqi-board-animation--checkmate img')).toBeVisible();
        expect(await result.jsonValue()).toEqual(['checkmate']);
      }
    });
  }
});

async function observeMateCue(page: Page) {
  return page.evaluateHandle(() => {
    const cues: string[] = [];
    const play = site.sound.play.bind(site.sound);
    site.sound.play = (name, ...args) => {
      if (['checkmate', 'victory', 'defeat'].includes(name)) cues.push(name);
      return play(name, ...args);
    };
    return cues;
  });
}

test('winning the final capture plays the Xiangqi checkmate animation and sound', async ({ page }) => {
  const fen = '4/4/4/4/4/4/p3/R3 w banqi r 0 1 -';
  await page.goto('/analysis?' + new URLSearchParams({ fen }));
  const board = page.locator('#xiangqi-board.board-assets-ready');
  const sound = await observeMateCue(page);
  await board.locator('piece.white.r-piece').click({ force: true });
  await board.locator('piece.black.p-piece').click({ force: true });
  await expect(board.locator('.xiangqi-board-animation--checkmate img')).toBeVisible();
  expect(await sound.jsonValue()).toEqual(['checkmate']);
});

test('BanqiFish marks the exact covered piece it recommends flipping', async ({ page }) => {
  await page.goto('/analysis/banqi');
  await enableEngine(page);
  const move = page.locator('#xiangqi-engine-lines .pv-san').first();
  await expect(move).toHaveText(/flip/i);
  const square = (await move.getAttribute('data-uci'))!.slice(0, 2);
  const board = page.locator('#xiangqi-board');
  const marker = board.locator('.xiangqi-recommended-flip').last();
  await expect(marker).toBeVisible();
  await expect
    .poll(() =>
      marker.evaluate(el => {
        const bounds = el.closest('cg-container')?.querySelector('cg-board')?.getBoundingClientRect();
        const badge = el.querySelector('circle');
        if (!bounds?.width || !badge) return;
        const matrix = badge.getScreenCTM();
        if (!matrix) return;
        const { x, y } = new DOMPoint(badge.cx.baseVal.value, badge.cy.baseVal.value).matrixTransform(matrix);
        const column = ((x - bounds.x) * 4) / bounds.width;
        const row = ((y - bounds.y) * 8) / bounds.height;
        const file = Math.floor(column);
        const rank = 8 - Math.floor(row);
        if (Math.abs(column - file - 0.5) > 0.02 || Math.abs(row - Math.floor(row) - 0.5) > 0.02) return;
        return String.fromCharCode(97 + file) + rank;
      }),
    )
    .toBe(square);
  await move.click();
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('clicking a Black capture recommendation carries the attacker over its victim', async ({ page }) => {
  const fen = '4/4/4/4/4/1P2/K3/p2k w banqi b 0 1 -';
  await page.goto('/analysis?' + new URLSearchParams({ fen }));
  await enableEngine(page);
  const board = page.locator('#xiangqi-board');
  await expect(board.locator('.xiangqi-recommended-arrow polygon').first()).toHaveAttribute(
    'fill',
    '#282828',
  );
  const capture = await board.evaluateHandle(el => ({
    observed: new Promise<boolean>(resolve => {
      const observer = new MutationObserver(() => {
        const attacker = el.querySelector('cg-board piece.black.p-piece.xiangqi-motion-piece');
        const flight = el.querySelector('cg-container > .banqi-capture-flight');
        if (!attacker || !flight) return;
        observer.disconnect();
        const stack = attacker.querySelector('.xiangqi-motion-stack');
        const effect = stack?.getAnimations()[0]?.effect as KeyframeEffect | undefined;
        resolve(
          !!effect?.getKeyframes().some(frame => String(frame.transform).includes('rotateX(27deg)')) &&
            Number(window.getComputedStyle(attacker).zIndex) > Number(window.getComputedStyle(flight).zIndex),
        );
      });
      observer.observe(el, { subtree: true, childList: true });
    }),
  }));
  await page.locator('#xiangqi-engine-lines .pv-san[data-uci="a1a2"]').click();
  expect(await capture.evaluate(result => result.observed)).toBe(true);
  await expect(board.locator('.xiangqi-motion-piece, .banqi-capture-flight')).toHaveCount(0);
  await expect(page.locator('[data-victim="K"]')).toHaveAttribute('data-count', '1');
});

test('a black opening assigns seats and updates the next reveal probabilities', async ({ page }) => {
  await page.goto('/analysis/banqi');
  const board = page.locator('#xiangqi-board.board-assets-ready');
  await board.focus();
  await page.keyboard.press('Enter');
  const choices = page.getByRole('dialog');
  await expect(choices.getByRole('button', { name: 'Black Horse (2/32)' })).toBeVisible();
  await choices.getByRole('button', { name: 'Black Horse (2/32)' }).click();
  await expect(board).toHaveAttribute('data-turn', 'black');
  await board.focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await expect(choices.getByRole('button', { name: 'Black Horse (1/31)' })).toBeVisible();
  await expect(choices.getByRole('button', { name: 'Red Soldier (5/31)' })).toBeVisible();
});

for (const reversed of [false, true]) {
  test(
    reversed ? 'the reversed board respects reduced motion' : 'a capture makes one flight to its rail',
    async ({ page }) => {
      await page.emulateMedia({ reducedMotion: reversed ? 'reduce' : 'no-preference' });
      const fen = '4/4/4/4/4/1p2/k3/P2K w banqi r 0 1 -';
      await page.goto('/analysis?' + new URLSearchParams({ fen, color: reversed ? 'black' : 'red' }));
      const board = page.locator('#xiangqi-board.board-assets-ready cg-board');
      const victim = page.locator('[data-victim="k"]');
      await expect(victim).toHaveAttribute('aria-label', 'Black General captured, 0 of 1');
      const flights = await page.evaluateHandle(() => {
        const durations: number[] = [];
        new MutationObserver(records => {
          for (const record of records)
            for (const node of record.addedNodes) {
              if (node instanceof Element && node.classList.contains('banqi-capture-flight'))
                durations.push(Number(node.getAnimations()[0]?.effect?.getTiming().duration));
            }
        }).observe(document.querySelector('#xiangqi-board cg-container')!, { childList: true });
        return durations;
      });
      const bounds = (await board.boundingBox())!;
      const x = bounds.x + ((reversed ? 3.5 : 0.5) * bounds.width) / 4;
      for (const rank of [1, 2])
        await page.touchscreen.tap(x, bounds.y + ((reversed ? rank - 0.5 : 8.5 - rank) * bounds.height) / 8);
      await expect(victim).toHaveAttribute('aria-label', 'Black General captured, 1 of 1');
      await expect(board.locator('piece.black.k-piece')).toHaveCount(0);
      expect(await flights.jsonValue()).toEqual(reversed ? [] : [445]);
    },
  );
}
