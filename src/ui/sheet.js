/** Phones, either way up, and very low windows. style.css uses the same query. */
export const COMPACT = matchMedia('(max-width:900px),(max-height:500px)');
const SIDE = matchMedia('(orientation:landscape)');      // the sheet then comes in from the right

/** The settings panel as a drawer on small screens. On large ones it is always there and this does nothing. */
export function makeSheet({ panel, grip, scrim, opener, closer }) {
  const body = document.body, isOpen = () => body.classList.contains('sheet');
  /** the picture moves to the middle of what the sheet leaves free */
  const lift = () => { const open = isOpen(); body.style.setProperty('--lift-x', open && SIDE.matches ? `${-panel.offsetWidth / 2}px` : '0px'); body.style.setProperty('--lift-y', open && !SIDE.matches ? `${-panel.offsetHeight * 0.45}px` : '0px'); };
  const show = (open) => { body.classList.toggle('sheet', open && COMPACT.matches); opener.setAttribute('aria-expanded', String(isOpen())); lift(); };
  opener.onclick = () => { show(!isOpen()); if (isOpen() && opener.matches(':focus-visible')) closer.focus(); };
  closer.onclick = scrim.onclick = () => show(false);
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && isOpen()) { show(false); opener.focus(); } });
  COMPACT.addEventListener('change', () => show(false)); new ResizeObserver(lift).observe(panel);

  let from = null;      // where the drag on the grip began
  const pull = (e) => Math.max(0, SIDE.matches ? e.clientX - from.x : e.clientY - from.y);
  grip.addEventListener('pointerdown', (e) => { if (!isOpen() || closer.contains(e.target)) return; from = { x: e.clientX, y: e.clientY, t: e.timeStamp }; grip.setPointerCapture(e.pointerId); panel.style.transition = 'none'; });
  grip.addEventListener('pointermove', (e) => { if (from) panel.style.transform = `translate${SIDE.matches ? 'X' : 'Y'}(${pull(e)}px)`; });
  const drop = (e) => {
    if (!from) return; const d = pull(e), fast = d / Math.max(1, e.timeStamp - from.t) > 0.5, tap = Math.hypot(e.clientX - from.x, e.clientY - from.y) < 5;
    from = null; panel.style.transition = panel.style.transform = ''; if (e.type === 'pointerup' && (tap || d > 90 || (fast && d > 24))) show(false);
  };
  grip.addEventListener('pointerup', drop); grip.addEventListener('pointercancel', drop);
  return { close: () => show(false) };
}

/** One-line bars that scroll sideways: they fade at an end that hides something, and turn a mouse wheel into sideways travel. */
export function makeStrips() {
  const ends = (s) => { s.classList.toggle('more-l', s.scrollLeft > 2); s.classList.toggle('more-r', s.scrollLeft + s.clientWidth < s.scrollWidth - 2); }, seen = new ResizeObserver((list) => list.forEach(({ target: s }) => { const on = s.querySelector('.on'); if (on) reveal(on); ends(s); }));
  for (const s of document.querySelectorAll('.strip')) {
    s.addEventListener('scroll', () => ends(s), { passive: true }); seen.observe(s);
    s.addEventListener('wheel', (e) => { if (s.scrollWidth > s.clientWidth && Math.abs(e.deltaY) > Math.abs(e.deltaX)) { s.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });
  }
}
/** brings a button to the middle of the bar it is in */
export function reveal(button, smooth) {
  const s = button.closest('.strip'); if (!s || s.scrollWidth <= s.clientWidth) return;
  const a = button.getBoundingClientRect(), b = s.getBoundingClientRect();
  s.scrollTo({ left: s.scrollLeft + a.left - b.left - (b.width - a.width) / 2, behavior: smooth ? 'smooth' : 'instant' });
}
