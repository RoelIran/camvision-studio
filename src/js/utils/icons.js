/**
 * Line icons (Lucide-style geometry, ISC license) rendered from the SVG sprite
 * declared at the top of index.html (<symbol id="i-NAME">).
 */

/** Returns the markup of a decorative icon; the surrounding control carries the accessible name. */
export function icon(name, extraClass = '') {
  const cls = extraClass ? `ico ${extraClass}` : 'ico';
  return `<svg class="${cls}" aria-hidden="true" focusable="false"><use href="#i-${name}"></use></svg>`;
}
