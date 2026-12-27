import { HEAT, rampAt } from '../materials/index.js';
import { MAP } from '../foot/fit.js';
import { SOCKS } from '../sock/index.js';
import { SHOES } from '../shoe/index.js';
import { dress } from './icons.js';
import { COMPACT } from './sheet.js';

const el = (tag, cls, html = '') => Object.assign(document.createElement(tag), { className: cls, innerHTML: html });
const ROWS = [['toe', '鞋头余量'], ['arch', '足弓离垫'], ['ball', '前掌侧压入'], ['peak', '行走跟离垫'], ['rim', '鞋口挤压'], ['kPa', '足底峰压']], GAP_MAX = 12;

/** Read-out of the fit scene: legend, one card per combination (plantar map, four numbers, heel clearance over the cycle), name tags in the view. */
export class FitCards {
  constructor(pairs, pick) {
    const root = this.root = el('section', ''); root.id = 'fit'; this.key = root.appendChild(el('div', 'key')); const cards = root.appendChild(el('div', 'cards')); this.tagEls = [];
    const fold = root.appendChild(el('button', 'fold')); dress(fold, 'fold'); fold.setAttribute('aria-label', '收起或展开读数卡'); fold.onclick = () => fold.setAttribute('aria-expanded', String(!root.classList.toggle('folded'))); fold.setAttribute('aria-expanded', 'true');
    this.cards = pairs.map((p, i) => {
      const name = `${SHOES[p.shoe].name} · ${SOCKS[p.foot].name}`, c = cards.appendChild(el('button', 'card', `<b>${name}</b><canvas class="sole" width="${MAP.w * 4}" height="${MAP.h * 4}" aria-label="脚底热图"></canvas><dl>${ROWS.map(([k, n]) => `<dt>${n}</dt><dd data-k="${k}"></dd>`).join('')}</dl><canvas class="trace" width="600" height="72" aria-label="一个步态周期内的跟离垫高度"></canvas>`)); c.onclick = () => pick(i);
      this.tagEls.push(document.body.appendChild(el('div', 'tag', name))); const small = document.createElement('canvas'); small.width = MAP.w; small.height = MAP.h;
      return { c, sole: c.querySelector('.sole').getContext('2d'), trace: c.querySelector('.trace').getContext('2d'), dd: Object.fromEntries([...c.querySelectorAll('dd')].map((d) => [d.dataset.k, d])), small, img: new ImageData(MAP.w, MAP.h) };
    });
    root.appendChild(el('p', '', '跟离垫取上个完整周期峰值，换参数或拖相位后重测。其余为站立中期快照，压力图下也更新。— 表示待站立。鞋腔网格 3 mm，足底压强为模型估算。')); document.body.append(root);
  }
  /** the part of the view that cards and panel leave free, when the window has changed; captures keep the framing the films were made with */
  room() {
    const w = innerWidth, h = innerHeight; if (this.seen === `${w}x${h}` || document.body.classList.contains('shot')) return null; this.seen = `${w}x${h}`;
    const { right, top } = this.root.getBoundingClientRect(), wide = right > w * 0.6;      // upright phones: the cards lie along the bottom
    return { w, h, up: wide ? (h - top - 54) / 2 : 0, x0: wide ? 0 : right, x1: wide ? w : COMPACT.matches ? w - 72 : document.querySelector('#panel').getBoundingClientRect().left };
  }
  legend(kind) { const h = HEAT[kind], n = h.max / h.line, ticks = Array.from({ length: 5 }, (_, i) => h.max * i / 4), bar = Array.from({ length: 12 }, (_, i) => `rgb(${rampAt(kind, i / 11)})`).join(','); this.key.innerHTML = `<b>${h.name}</b><span>${h.note}，${h.unit || 'mm'}</span><i style="background:linear-gradient(90deg,${bar})"></i><div>${ticks.map((t, i) => `<em>${+t.toFixed(2)}${i === 4 ? '+' : ''}</em>`).join('')}</div>`; this.key.title = `等值线每 ${h.max / n} ${h.unit || 'mm'}`; }
  place(pts, grid, focus) { pts.forEach(([x, y], i) => { const t = this.tagEls[i]; t.style.transform = `translate(${((x + 1) / 2 * innerWidth).toFixed(1)}px,${((1 - y) / 2 * innerHeight).toFixed(1)}px) translate(-50%,26px)`; t.hidden = !grid; this.cards[i].c.classList.toggle('on', !grid && i === focus); }); }
  update(probes, kind, phase) {
    const h = HEAT[kind]; probes.forEach((q, i) => {
      const { dd, sole, small, img, trace: g } = this.cards[i], r = q.read(), mm = (v) => (v * 1000).toFixed(1) + ' mm'; for (const k in dd) dd[k].textContent = r[k] == null ? (k === 'peak' ? '未满一圈' : '—') : k === 'kPa' ? Math.round(r.kPa) + ' kPa' : mm(r[k]);
      const { sum, wt } = q.plantar(); for (let k = 0; k < sum.length; k++) { const w = wt[k], c = w > 0 ? rampAt(kind, sum[k] / w * h.sign * 1000 / h.max) : [0, 0, 0], o = (k - k % MAP.w) + MAP.w - 1 - k % MAP.w; img.data.set([...c, Math.min(1, w * 4) * 255], o * 4); }      // toes left, as in the view
      small.getContext('2d').putImageData(img, 0, 0); sole.imageSmoothingQuality = 'high'; sole.clearRect(0, 0, sole.canvas.width, sole.canvas.height); sole.drawImage(small, 0, 0, sole.canvas.width, sole.canvas.height);
      const { width: W, height: H } = g.canvas, X = (k) => 6 + k / 83 * (W - 12), Y = (v) => H - 8 - Math.min(1, v * 1000 / GAP_MAX) * (H - 18); g.clearRect(0, 0, W, H); g.strokeStyle = '#ffffff22'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, H - 8); g.lineTo(W, H - 8); g.stroke();
      g.strokeStyle = '#b9c4ca'; g.lineWidth = 4; g.lineJoin = 'round'; g.beginPath(); let pen = false; q.gap.forEach((v, k) => { if (Number.isNaN(v)) return; g[pen ? 'lineTo' : 'moveTo'](X(k), Y(v)); pen = true; }); g.stroke();
      const k = Math.round(phase * 84) % 84, v = q.gap[k]; if (!Number.isNaN(v)) { g.fillStyle = '#fff'; g.beginPath(); g.arc(X(k), Y(v), 8, 0, 7); g.fill(); }
    });
  }
  dispose() { this.root.remove(); for (const t of this.tagEls) t.remove(); }
}
