import { requestIdleCallbackSafe } from '@/common';

import { alert } from './dialogs';

const selector = '.cf-turnstile';

export default function turnstile($form: Cash): void {
  $form.find(selector).each(function (this: HTMLDivElement) {
    const turnstileDiv = this;
    $form.find('.submit').prop('disabled', true);
    turnstileDiv.innerHTML = '';
    const options = Object.assign({}, turnstileDiv.dataset);
    const showError = (message: string | false) => {
      const $err = $form.find('.cf-turnstile-error');
      if (message) $err.empty().append($('<p>').text(message)).removeClass('none');
      else $err.addClass('none');
    };
    requestIdleCallbackSafe(() => {
      window.turnstile.render(selector, {
        ...options,
        appearance: 'interaction-only',
        callback: () => {
          $form.find('.submit').prop('disabled', false);
          showError(false);
        },
        'error-callback': (errorCode: string) => {
          showError(i18n.site.captchaErrorDetail(errorCode, troubleshooting(errorCode)));
        },
        'expired-callback': () => {
          showError(i18n.site.captchaExpired);
        },
        'timeout-callback': () => {
          showError(i18n.site.captchaTimedOut);
        },
        'unsupported-callback': () => {
          alert(i18n.site.captchaUnsupportedBrowserLogin);
          showError(i18n.site.captchaUnsupportedBrowser);
        },
      });
    });
  });
}

// https://developers.cloudflare.com/turnstile/troubleshooting/client-side-errors/error-codes/
function troubleshooting(code: string): string {
  switch (code) {
    case '110600': // Challenge timed out
    case '200100': // Clock or cache problem
      return i18n.site.captchaCheckSystemClock;
    case '200500': // Iframe load error
      return i18n.site.captchaFailedToLoad;
    case '110100': // Invalid sitekey
    case '110110': // Sitekey not found
    case '110200': // Domain not authorized
    case '400020': // Invalid sitekey
    case '400070': // Sitekey disabled
      return i18n.site.captchaReportIssue;
    default:
      return i18n.site.captchaUnknownError;
  }
}
