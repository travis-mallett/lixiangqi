const make = (name: string, volume?: number) => {
  // Learning cues belong to the course, independently of the user's move sound set.
  site.sound.load(name, site.asset.url(`sound/standard/${name[0].toUpperCase() + name.slice(1)}.mp3`));
  return () => site.sound.play(name, volume);
};

export const move = () => site.sound.play('move');
export const take = make('learnCapture', 0.4);
export const levelStart = make('learnLevelStart');
export const levelEnd = make('learnLevelComplete');
export const stageStart = make('learnStageStart');
export const stageEnd = make('learnStageComplete');
export const failure = make('learnFailure');
