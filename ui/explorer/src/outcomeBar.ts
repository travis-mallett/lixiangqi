export function outcomeBar(red: number, draws: number, black: number): HTMLSpanElement {
  const bar = document.createElement('span');
  bar.className = 'bar opening-outcomes';
  const total = red + draws + black;
  const values = [
    [red, 'red'],
    [draws, 'draws'],
    [black, 'black'],
  ] as const;
  for (const [value, className] of values) {
    const span = document.createElement('span');
    span.className = className;
    const percent = total ? (value * 100) / total : 0;
    const rounded = Math.round(percent);
    span.style.width = `${percent}%`;
    span.textContent = rounded >= 12 ? `${rounded}%` : '';
    span.title = `${rounded}% (${value.toLocaleString()})`;
    bar.append(span);
  }
  return bar;
}
