import { blurIfEscape, blurIfPrimaryClick, memoize } from 'lib';
import { clamp } from 'lib/algo';
import { isTouchDevice } from 'lib/device';
import { pubsub } from 'lib/pubsub';
import { wsSend } from 'lib/socket';
import { spinnerHtml } from 'lib/view';
import { json } from 'lib/xhr';

import { loadEsm } from './asset';

export default function () {
  const top = document.getElementById('top');
  if (!top) return;

  const initiatingHtml = `<div class="initiating">${spinnerHtml()}</div>`,
    isVisible = (selector: string) => {
      const el = document.querySelector(selector),
        display = el && window.getComputedStyle(el).display;
      return display && display !== 'none';
    };

  $(top).on('click', '.toggle', function (this: HTMLElement, e: Event) {
    blurIfPrimaryClick(e);
    const $p = $(this).parent().toggleClass('shown');
    $p.siblings('.shown').removeClass('shown');
    setTimeout(() => {
      const handler = (e: Event) => {
        const target = e.target as HTMLElement;
        if (!target.isConnected || $p[0]?.contains(target)) return;
        $p.removeClass('shown');
        $('html').off('click', handler);
      };
      $('html').on('click', handler);
    }, 10);
    return false;
  });

  top.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    const open = (event.target as HTMLElement).closest<HTMLElement>('.shown');
    if (!open) return;
    event.preventDefault();
    open.classList.remove('shown');
    open.querySelector<HTMLElement>('.toggle')?.focus();
  });

  {
    // challengeApp
    let instance: Promise<any> | undefined;
    const $toggle = $('#challenge-toggle'),
      $countSpan = $toggle.find('span');
    $toggle.one('mouseover click', () => load());
    const load = function (data?: any) {
      if (instance) return;
      const $el = $('#challenge-app').html(initiatingHtml);
      instance = loadEsm('challenge', {
        css: 'challenge',
        init: {
          el: $el[0],
          data,
          show() {
            if (!isVisible('#challenge-app')) $toggle.trigger('click');
          },
          setCount(nb: number) {
            const newTitle = $countSpan.attr('title')!.replace(/\d+/, nb.toString());
            $countSpan.data('count', nb).attr('title', newTitle).attr('aria-label', newTitle);
          },
          pulse() {
            $toggle.addClass('pulse');
          },
        },
      });
    };
    pubsub.on('socket.in.challenges', async data => {
      if (!instance) load(data);
      else (await instance).update(data);
    });

    pubsub.on('challenge-app.open', () => $toggle.trigger('click'));
  }

  {
    // notifyApp
    let instance: Promise<any> | undefined;
    const $toggle = $('#notify-toggle'),
      $countSpan = $toggle.find('span'),
      selector = '#notify-app';

    let revision = 0,
      readVersion = 0;
    const updateUnread = (nb: number | 'increment') => {
      revision++;
      const existing = ($countSpan.data('count') as number) || 0;
      if (nb === 'increment') nb = existing + 1;
      if (isVisible(selector)) nb = 0;
      const newTitle = $countSpan.attr('title')!.replace(/\d+/, nb.toString());
      $countSpan.data('count', nb).attr('title', newTitle).attr('aria-label', newTitle);
      return nb > existing;
    };

    if ($countSpan.length) {
      // Cover reads between rendering this page and joining the socket, and events missed offline.
      let reconnecting = false;
      pubsub.on('socket.close', () => {
        reconnecting = true;
        revision++;
      });
      pubsub.on('socket.open', () => {
        if (!reconnecting && !$countSpan.data('count')) return;
        reconnecting = false;
        const pending = ++revision;
        void json<{ unread: number }>('/notify/count').then(
          ({ unread }) => {
            if (revision === pending) updateUnread(unread);
          },
          () => {}, // A subsequent socket update or opening the bell reconciles the count.
        );
      });
      pubsub.on('socket.in.notificationsRead', () => {
        readVersion++;
        updateUnread(0);
      });
    }

    const load = (data?: any) => {
      if (instance) return;
      const initialReadVersion = readVersion;
      const $el = $('#notify-app').html(initiatingHtml);
      instance = loadEsm('notify', {
        css: 'notify',
        init: {
          el: $el.empty()[0],
          get data() {
            return initialReadVersion === readVersion ? data : undefined;
          },
          readVersion: () => readVersion,
          isVisible: () => isVisible(selector),
          updateUnread,
          show() {
            if (!isVisible(selector)) $toggle.trigger('click');
          },
          setNotified() {
            wsSend('notified');
          },
          pulse() {
            $toggle.addClass('pulse');
          },
        },
      });
    };

    $toggle
      .one('mouseover click', () => load())
      .on('click', () => {
        if ('Notification' in window) Notification.requestPermission();
        setTimeout(async () => {
          if (instance && isVisible(selector)) (await instance).onShow();
        }, 200);
      });

    pubsub.on('socket.in.notifications', async data => {
      if (!instance) load(data);
      else {
        const version = readVersion;
        const bell = await instance;
        if (version === readVersion) bell.update(data);
      }
    });
  }

  {
    // dasher
    const load = memoize(() => loadEsm('dasher', { css: 'dasher' }));
    $('#top .dasher .toggle').one('mouseover click', function (this: HTMLElement) {
      $(this).removeAttr('href');
      load();
    });
  }

  {
    // cli
    const $wrap = $('#clinput');
    if (!$wrap.length) return;
    const $input = $wrap.find('input');
    let booted = false;
    let hoverFocus = false;
    const boot = () => {
      if (booted) return;
      booted = true;
      loadEsm('cli', { init: { input: $input[0] } }).catch(() => (booted = false));
    };
    $input.on('pointerdown keydown input', () => {
      hoverFocus = false;
    });
    $input.on({
      focus() {
        boot();
        $('body').addClass('clinput');
        top.classList.remove('hide');
      },
    });
    $wrap.on({
      keydown: blurIfEscape,
      focusout(e: FocusEvent) {
        if (e.relatedTarget instanceof Node && $wrap[0]!.contains(e.relatedTarget)) return;
        hoverFocus = false;
        $input.val('');
        $('body').removeClass('clinput');
      },
    });
    $wrap.find('a').on({
      mouseover: boot,
      mousedown(e: MouseEvent) {
        // Keep the input focused until the search icon decides whether to close it.
        if (e.button === 0) e.preventDefault();
      },
      click() {
        const close = !hoverFocus && document.activeElement === $input[0];
        hoverFocus = false;
        if (close) $input[0]!.blur();
        else $input[0]!.focus();
      },
    });
    if (!isTouchDevice()) {
      $wrap.on('pointerenter', (e: PointerEvent) => {
        if (e.pointerType !== 'mouse') return;
        if (!$wrap[0]!.contains(document.activeElement)) {
          hoverFocus = true;
          $input[0]!.focus();
        }
      });
      $wrap.on('pointerleave', (e: PointerEvent) => {
        if (e.pointerType !== 'mouse') return;
        if (hoverFocus && !$input.val()) $input[0]!.blur();
      });
    }
    site.mousetrap
      .bind('/', () => {
        $input.val('/');
        $input[0]!.focus();
      })
      .bind('s', () => {
        $input[0]!.focus();
      });
  }

  {
    // stick top bar
    let lastY = window.scrollY;
    if (lastY > 0) top.classList.add('scrolled');

    window.addEventListener(
      'scroll',
      () => {
        const y = window.scrollY;
        top.classList.toggle('scrolled', y > 0);
        if (document.body.classList.contains('clinput')) {
          lastY = Math.max(0, y);
          return;
        }
        if (y > lastY + 10) top.classList.add('hide');
        else if (y <= clamp(lastY - 20, { min: 0, max: document.body.scrollHeight - window.innerHeight }))
          top.classList.remove('hide');
        else return;

        lastY = Math.max(0, y);
      },
      { passive: true },
    );

    if (!isTouchDevice() || site.blindMode || !document.querySelector('main.analyse')) return;

    // double tap to align top of board with viewport
    document.querySelector<HTMLElement>('.main-board')?.addEventListener(
      'dblclick',
      e => {
        lastY = -9999;
        window.scrollTo({
          top: parseInt(window.getComputedStyle(document.body).getPropertyValue('---site-header-height')),
          behavior: 'instant',
        });
        e.preventDefault();
      },
      { passive: true },
    );
  }
}
