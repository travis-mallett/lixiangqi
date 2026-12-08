import { h, type VNode } from 'snabbdom';

import { alert, confirm } from 'lib/view';
import { json as xhrJson, form as xhrForm } from 'lib/xhr';

import { enhance, isMoreThanText } from './enhance';
import { scroller } from './scroller';

export const renderText = (text: string, teamSubscription = false) =>
  isMoreThanText(text) || text.includes('.')
    ? h('t', {
        key: text,
        hook: {
          create(_, vnode: VNode) {
            const el = vnode.elm as HTMLElement;
            el.innerHTML = enhance(text, teamSubscription);
            el.querySelectorAll('img').forEach(c =>
              c.addEventListener('load', scroller.auto, { once: true }),
            );
            $('form.unsub', el).on('submit', function (this: HTMLFormElement) {
              teamUnsub(this);
              return false;
            });
          },
        },
      })
    : h('t', text);

const teamUnsub = async (form: HTMLFormElement) => {
  if (await confirm(i18n.site.unsubscribePrompt))
    xhrJson(form.action, {
      method: 'post',
      body: xhrForm({ subscribe: false }),
    }).then(() => alert(i18n.site.unsubscribeDone));
};
