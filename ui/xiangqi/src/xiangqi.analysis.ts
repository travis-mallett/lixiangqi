import type { BoardPreferences } from 'lib/board';

import { initThreeKingdomsAnalysis } from './analysisThreeKingdoms';

export default async function init(preferences: BoardPreferences = {}): Promise<void> {
  await initThreeKingdomsAnalysis(preferences);
}
