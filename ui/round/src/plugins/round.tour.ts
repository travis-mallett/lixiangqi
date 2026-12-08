import Shepherd from 'shepherd.js';

import { escapeHtml } from 'lib/common';

import type { RoundTour } from '../interfaces';

export function initModule(): RoundTour {
  return {
    corresRematchOffline,
  };

  function corresRematchOffline() {
    const tour = new Shepherd.Tour();

    tour.addStep({
      title: escapeHtml(i18n.site.roundTourChallengedToRematch),
      text: escapeHtml(i18n.site.roundTourOfflineRematchHelp),
      attachTo: {
        element: 'button.rematch',
        on: 'bottom',
      },
      buttons: [
        {
          action() {
            return this.next();
          },
          text: escapeHtml(i18n.site.roundTourAcknowledgeRematch),
        },
      ],
    });

    tour.start();
  }
}
