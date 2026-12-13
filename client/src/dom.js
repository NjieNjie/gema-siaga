const SVG_NS = 'http://www.w3.org/2000/svg';
const SAFE_HTML_TAGS = new Set(['P', 'BR', 'UL', 'OL', 'LI', 'STRONG', 'B', 'EM', 'I']);

/**
 * Create a DOM element declaratively using textContent (never raw innerHTML).
 */
export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, val] of Object.entries(attrs || {})) {
    if (val === undefined || val === null || val === false) continue;
    if (key === 'className') {
      node.className = String(val);
    } else if (key === 'dataset' && typeof val === 'object') {
      for (const [dk, dv] of Object.entries(val)) {
        node.dataset[dk] = String(dv);
      }
    } else if (key.startsWith('on') && typeof val === 'function') {
      node.addEventListener(key.slice(2).toLowerCase(), val);
    } else if (val === true) {
      node.setAttribute(key, '');
    } else {
      node.setAttribute(key, String(val));
    }
  }
  for (const child of children.flat()) {
    if (child === undefined || child === null || child === false) continue;
    if (child instanceof Node) {
      node.appendChild(child);
    } else {
      node.appendChild(document.createTextNode(String(child)));
    }
  }
  return node;
}

/**
 * Render sanitized official PVMBG HTML safely using DOMParser + strict node cloning.
 * Never touches live innerHTML.
 */
export function renderSanitizedHtml(container, htmlString) {
  container.replaceChildren();
  if (!htmlString) return;

  const parsed = new DOMParser().parseFromString(String(htmlString), 'text/html');
  const walk = (srcNode, destParent) => {
    for (const child of srcNode.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        destParent.appendChild(document.createTextNode(child.textContent || ''));
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        const tag = child.tagName.toUpperCase();
        if (SAFE_HTML_TAGS.has(tag)) {
          const safeEl = document.createElement(tag.toLowerCase());
          if (tag !== 'BR') {
            walk(child, safeEl);
          }
          destParent.appendChild(safeEl);
        } else {
          walk(child, destParent);
        }
      }
    }
  };
  walk(parsed.body, container);
}

/**
 * Render a crisp 18px Lucide SVG icon node without innerHTML.
 */
export function createLucideSvg(iconNodes, size = 18) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.5');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');

  if (Array.isArray(iconNodes)) {
    for (const [childTag, attrs] of iconNodes) {
      const child = document.createElementNS(SVG_NS, childTag);
      for (const [k, v] of Object.entries(attrs || {})) {
        child.setAttribute(k, String(v));
      }
      svg.appendChild(child);
    }
  }
  return svg;
}

export function formatTimeDisplay(isoOrLocal) {
  if (!isoOrLocal) return '-';
  const parsed = Date.parse(isoOrLocal);
  if (!Number.isFinite(parsed)) return String(isoOrLocal);
  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(parsed));
}
