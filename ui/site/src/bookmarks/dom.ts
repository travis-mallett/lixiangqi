import type { LiconValue } from 'lib/licon';

// Names, descriptions and notes are always inserted as text nodes.
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...children: (string | Node)[]) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  node.append(...children);
  return node;
}

export function button(label: string, action: () => void, cls = '', icon?: LiconValue) {
  const node = el('button', cls);
  node.type = 'button';
  if (icon) {
    node.title = label;
    node.setAttribute('aria-label', label);
    node.dataset.icon = icon;
  } else node.textContent = label;
  node.onclick = action;
  return node;
}

export function checkbox(label: string, checked = false) {
  const input = el('input');
  input.type = 'checkbox';
  input.setAttribute('aria-label', label);
  input.checked = checked;
  return input;
}
