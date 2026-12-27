/** Line icons, 24 × 24, drawn with currentColor. */
const PATHS = {
  orbit: '<circle cx="12" cy="12" r="3"/><path d="M20.5 9.5C19 13 15 16.500 10.500 17.500S2.700 17 3.500 14.500 9 8.200 13.500 7s8 .2 7 2.500z"/>',
  fluid: '<path d="M12 3.500s6.200 6.300 6.200 10.700a6.200 6.200 0 0 1-12.400 0C5.800 9.800 12 3.500 12 3.500z"/><path d="M9 14.500a3 3 0 0 0 2.600 2.900"/>',
  splat: '<path d="M3 9.500h6L12.500 7v10L9 14.500H3z"/><path d="M16 12h5M16 8.500l3.500-1.700M16 15.500l3.500 1.700"/>',
  tickle: '<path d="M4 20 14 10"/><path d="M8 16C6.500 9 12 4.500 20 4c-.5 8-5 13.500-12 12zM12.500 11.500V7M12.500 11.500H17"/>',
  tear: '<path d="M5.500 4v16M18.500 4v16"/><path d="m13 4-2.500 4.500 3.500 3-3.500 3.500 2.500 5"/>',
  dryer: '<path d="M3 9h10.500a2.700 2.700 0 1 0-2.700-2.700M3 13h15a2.700 2.700 0 1 1-2.700 2.700M3 17h7.500"/>',
  steam: '<path d="M7 20c-2.500-3 2.500-5 0-8s1.500-5 0-7M12.500 20c-2.500-3 2.500-5 0-8s1.500-5 0-7M18 20c-2.500-3 2.500-5 0-8s1.500-5 0-7"/>',
  clear: '<path d="m4.500 14.500 9-9.500L20 11l-7.500 8.500H9zM9 10l6 6M12.500 19.500H20"/>',
  sound: '<path d="M4 9.500h3.500L12 6v12l-4.500-3.500H4zM15.500 9.500a3.600 3.600 0 0 1 0 5M18 7a7 7 0 0 1 0 10"/>',
  mute: '<path d="M4 9.500h3.500L12 6v12l-4.500-3.500H4zM16 9.800l4.500 4.500M20.500 9.800 16 14.300"/>',
  tune: '<path d="M4 7.500h8.500M17.500 7.500H20M4 16.500h2.500M11.500 16.500H20"/><circle cx="15" cy="7.500" r="2.500"/><circle cx="9" cy="16.500" r="2.500"/>',
  show: '<path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12z"/><circle cx="12" cy="12" r="2.800"/>',
  hide: '<path d="M6 7.300C3.700 9.200 2.500 12 2.500 12S6 18.500 12 18.500c1.700 0 3.200-.5 4.500-1.200M9.800 5.700c.7-.1 1.400-.2 2.200-.2 6 0 9.500 6.500 9.500 6.500s-.9 1.700-2.600 3.400M4 4l16 16"/>',
  close: '<path d="m6.500 6.500 11 11M17.500 6.500l-11 11"/>',
  prev: '<path d="m14.500 6-6 6 6 6"/>', next: '<path d="m9.500 6 6 6-6 6"/>', fold: '<path d="m6 9.500 6 6 6-6"/>',
};
/** Puts an icon in front of a button's text; without `text` the button keeps the label it has. */
export function dress(button, icon, text = button.textContent) {
  button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${PATHS[icon]}</svg>`;
  if (text) button.append(Object.assign(document.createElement('span'), { textContent: text }));
}
