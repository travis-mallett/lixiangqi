export function idleTimer(delay: number, onIdle: () => void, onWakeUp: () => void): () => void {
  const events = ['mousemove', 'touchstart', 'keydown'];

  let listening = false,
    active = true,
    lastSeenActive = performance.now();

  const onActivity = () => {
    if (!active) {
      // console.log('Wake up');
      onWakeUp();
    }
    active = true;
    lastSeenActive = performance.now();
    stopListening();
  };
  const onVisibilityChange = () => {
    if (!document.hidden) onActivity();
  };

  const startListening = () => {
    if (!listening) {
      events.forEach(e => document.addEventListener(e, onActivity));
      document.addEventListener('visibilitychange', onVisibilityChange);
      listening = true;
    }
  };

  const stopListening = () => {
    if (listening) {
      events.forEach(e => document.removeEventListener(e, onActivity));
      document.removeEventListener('visibilitychange', onVisibilityChange);
      listening = false;
    }
  };

  const interval = setInterval(() => {
    if (active && performance.now() - lastSeenActive > delay) {
      // console.log('Idle mode');
      onIdle();
      active = false;
    }
    startListening();
  }, 10000);

  return () => {
    clearInterval(interval);
    stopListening();
  };
}

export class Janitor {
  private readonly cleanupTasks: (() => void)[] = [];

  addListener<T extends EventTarget, E extends Event>(
    target: T,
    type: string,
    listener: (this: T, ev: E) => any,
    options?: boolean | AddEventListenerOptions,
  ): void {
    target.addEventListener(type, listener, options);
    this.cleanupTasks.push(() => target.removeEventListener(type, listener, options));
  }
  addCleanupTask(task: () => void): void {
    this.cleanupTasks.push(task);
  }
  cleanup(): void {
    for (const task of this.cleanupTasks) task();
    this.cleanupTasks.length = 0;
  }
}
