// Small helpers for making page elements.

export function el(tag, className, props = {}, ...children) {
  const node = document.createElement(tag);
  node.className = className;
  for (const [k, v] of Object.entries(props)) {
    if (k === 'text') node.textContent = v;
    else if (k === 'click') node.addEventListener('click', v);
    else node.setAttribute(k, v);
  }
  node.append(...children);
  return node;
}

export function button(className, icon, label, click, words) {
  const b = el('button', `btn ${className}`, { type: 'button', 'aria-label': label, click });
  b.append(el('span', 'icon', { text: icon, 'aria-hidden': 'true' }));
  if (words) b.append(el('span', 'words', { text: words }));
  return b;
}
