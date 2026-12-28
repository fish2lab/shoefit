/**
 * Top-of-viewport expressive emoji reaction bubble (`生气 / 害羞 / 挑逗`) triggered when issuing
 * commands (`命令穿上`, `命令脱下`, `命令踩挤`, `命令抬脚`) or naughty tactile interactions.
 */

const MOOD_META = {
  angry: { tag: '生气', sparks: ['💢', '⚡'], flush: 0.85 },
  shy:   { tag: '害羞', sparks: ['💗', '💦'], flush: 0.95 },
  tease: { tag: '挑逗', sparks: ['✨', '💋'], flush: 0.48 },
};

const LINES = {
  wear_dirty: {
    angry: [
      { emoji: '💢😤', line: '喂……里面全是这个，还命令我踩进去？！' },
      { emoji: '😡💦', line: '太坏了！都溢到鞋口外面来了啦！' },
      { emoji: '💢😣', line: '明知道鞋里黏糊糊的……你是故意的吧！' },
    ],
    shy: [
      { emoji: '😳💦', line: '呜……凉凉滑滑的，一下子全贴到脚趾上了……' },
      { emoji: '🫣💗', line: '脚趾忍不住蜷起来了……别一直盯着透明鞋面看呀' },
      { emoji: '🥺💧', line: '好、好羞耻……踩下去还发出那种声音……' },
    ],
    tease: [
      { emoji: '😏👠', line: '乖乖听话穿进去了哦……你现在很得意吧？' },
      { emoji: '🤭💦', line: '才这点量，我还以为你会更过分呢～' },
      { emoji: '😈✨', line: '想看它从鞋边挤出来？那就盯紧一点呀～' },
    ],
  },
  wear_clean: {
    tease: [
      { emoji: '😏✨', line: '好啦好啦，按你说的乖乖穿上了哦～' },
      { emoji: '🤭👠', line: '搭扣扣好了，这样合你的心意吗？' },
    ],
    shy: [
      { emoji: '😳✨', line: '被你一直看着穿鞋……有点不好意思啦' },
      { emoji: '🥺🎀', line: '嗯……穿好了，别靠那么近看嘛' },
    ],
    angry: [
      { emoji: '😤💢', line: '哼，动不动就下命令，真拿你没办法！' },
    ],
  },
  remove_dirty: {
    shy: [
      { emoji: '😳💧', line: '拉、拉丝了……踩在地上全都是湿印子啦……' },
      { emoji: '🫣💦', line: '脱下来脚上还黏糊糊的……好丢人……' },
      { emoji: '😖💗', line: '呜……脚底凉飕飕的，不要一直看脚印呀' },
    ],
    angry: [
      { emoji: '💢😳', line: '穿上又脱下，弄得到处都是！你负责擦干净！' },
      { emoji: '😤💦', line: '哼！拉那么长的丝，你满意了没有？！' },
    ],
    tease: [
      { emoji: '😏💦', line: '脱给你看了哦……连拉丝都舍不得断呢～' },
      { emoji: '🤭👣', line: '踩出来的湿脚印，是不是正好合你胃口呀？' },
    ],
  },
  remove_clean: {
    tease: [
      { emoji: '😏👣', line: '脱下来啦～这下可以光明正大地看了吧？' },
      { emoji: '🤭✨', line: '怎么，比起穿着鞋，更想看脱下来的样子？' },
    ],
    shy: [
      { emoji: '😳🫣', line: '在外面直接脱掉鞋子……有点害羞呢' },
      { emoji: '🥺💗', line: '好、好啦，脱掉了，别盯太久哦' },
    ],
    angry: [
      { emoji: '😤💢', line: '刚穿上又叫我脱！真爱折腾人！' },
    ],
  },
  squish: {
    shy: [
      { emoji: '😳💦', line: '呜呀……脚趾一蜷，鞋里咕叽咕叽的……' },
      { emoji: '🫣💗', line: '别让我一直踩挤啦……热气都捂出来了……' },
    ],
    angry: [
      { emoji: '💢😣', line: '还要我故意踩出声音来？！你这人真坏！' },
      { emoji: '😤💦', line: '够啦！再挤就要全漫出鞋口了啦！' },
    ],
    tease: [
      { emoji: '😏💦', line: '听见了吗？专门为你再踩重一点哦～' },
      { emoji: '😈👠', line: '脚跟抬起来拉丝的样子……眼睛都移不开了呢～' },
    ],
  },
  pose: {
    tease: [
      { emoji: '😏👣', line: '特地抬起来给你看的，脚趾勾一下怎么样？' },
      { emoji: '🤭✨', line: '这么想看足底的话，靠近一点也没关系哦～' },
    ],
    shy: [
      { emoji: '😳🫣', line: '把脚抬这么高给别人看……太让人害羞了啦……' },
      { emoji: '🥺💗', line: '脚趾张开好尴尬……你快看够了没呀' },
    ],
    angry: [
      { emoji: '😤💢', line: '就会提这种奇怪要求……只给看这一次哦！' },
    ],
  },
  mirror_extra: {
    shy: [
      { emoji: '😳🪞', line: '镜子里全照出来了啦……正反两面都躲不掉……' },
    ],
    tease: [
      { emoji: '😏🪞', line: '镜子里的倒影看得更清楚吧？要不要再贴近一点？' },
    ],
    angry: [
      { emoji: '💢🪞', line: '还特意挑在镜子前面命令我……太坏了吧！' },
    ],
  },
  squirt_shoe: {
    angry: [
      { emoji: '💢😠', line: '喂！你往我鞋里乱射什么呢？！' },
      { emoji: '😤💦', line: '别再往鞋里面灌啦！一会儿怎么穿呀！' },
    ],
    shy: [
      { emoji: '😳💦', line: '鞋里都已经积了一小洼了……你不会还想让我穿吧……' },
    ],
    tease: [
      { emoji: '😏💧', line: '往鞋里装这么多……是打算一会儿命令我踩进去吗？' },
    ],
  },
  squirt_foot: {
    shy: [
      { emoji: '😳💦', line: '呀！冰冰凉凉的……顺着丝袜滑下来了……' },
    ],
    angry: [
      { emoji: '💢😳', line: '喂！突然就往人家脚上乱喷！' },
    ],
  },
  mirror_splash: {
    angry: [
      { emoji: '💢🪞', line: '连镜子都被你弄得全是水渍了啦！' },
    ],
    shy: [
      { emoji: '😳🪞', line: '镜子上的水珠把倒影都照花啦……' },
    ],
    tease: [
      { emoji: '😏🪞', line: '镜面上都挂满水珠了……用热风帮我吹干净嘛～' },
    ],
  },
  tickle: {
    shy: [
      { emoji: '😖💗', line: '呀……好痒！脚趾自己停不下来啦……' },
      { emoji: '😳🪶', line: '不要挠脚心嘛……会忍不住缩脚的……' },
    ],
    tease: [
      { emoji: '🤭✨', line: '轻飘飘的好痒呀……你手法还挺坏的呢～' },
    ],
  },
  tear: {
    angry: [
      { emoji: '💢😳', line: '喂！好好的丝袜被你扯破了啦！' },
      { emoji: '😤⚡', line: '别撕了！越抽丝破洞越大了！' },
    ],
    shy: [
      { emoji: '😳🫣', line: '丝袜破开露出皮肤了……不要故意盯着破口看呀……' },
    ],
  },
};

export class ReactionBubble {
  constructor(hostEl) {
    this.el = hostEl;
    this.timer = 0;
    this.hideTimer = 0;
    this.cmdStreak = 0;
    this.lastCmdAt = 0;
    this.lastSoftAt = 0;
    this.lastMood = '';
    this.used = new Map();
  }

  _pickFrom(pool, key) {
    if (!pool?.length) return null;
    const prev = this.used.get(key) ?? -1;
    const idx = pool.length === 1 ? 0 : (prev + 1 + Math.floor(Math.random() * (pool.length - 1))) % pool.length;
    this.used.set(key, idx);
    return pool[idx];
  }

  _chooseMood(event, ctx) {
    const ml = Math.max(ctx.ml || 0, ctx.footMl || 0);
    const now = performance.now();
    const isCmd = event === 'wear' || event === 'remove' || event === 'squish' || event === 'pose';
    if (isCmd) {
      this.cmdStreak = (now - this.lastCmdAt < 14000) ? this.cmdStreak + 1 : 1;
      this.lastCmdAt = now;
    }

    // Weight mood naturally by context while guaranteeing healthy rotation across angry / shy / tease!
    let weights;
    if (event === 'wear') {
      if (ml >= 5.5) weights = { angry: 0.48, shy: 0.36, tease: 0.16 };
      else if (ml >= 0.4) weights = { shy: 0.46, angry: 0.28, tease: 0.26 };
      else weights = { tease: 0.50, shy: 0.34, angry: 0.16 };
    } else if (event === 'remove') {
      if (ml >= 0.6) weights = { shy: 0.44, tease: 0.30, angry: 0.26 };
      else weights = { tease: 0.48, shy: 0.36, angry: 0.16 };
    } else if (event === 'squish') {
      weights = ml >= 2 ? { shy: 0.42, angry: 0.32, tease: 0.26 } : { tease: 0.44, shy: 0.38, angry: 0.18 };
    } else if (event === 'pose') {
      weights = { tease: 0.48, shy: 0.38, angry: 0.14 };
    } else if (event === 'tear') {
      weights = { angry: 0.65, shy: 0.35 };
    } else if (event === 'tickle') {
      weights = { shy: 0.68, tease: 0.32 };
    } else if (event === 'squirt_shoe') {
      weights = ml >= 6 ? { angry: 0.55, shy: 0.25, tease: 0.20 } : { angry: 0.40, shy: 0.30, tease: 0.30 };
    } else if (event === 'mirror_splash') {
      weights = { angry: 0.52, tease: 0.48 };
    } else {
      weights = { shy: 0.55, angry: 0.45 };
    }

    // Repeated rapid commands ramp up flustered/angry or teasing spice; down-weight repeating identical mood twice!
    if (isCmd && this.cmdStreak >= 3 && 'angry' in weights) weights.angry += 0.26;
    if (this.lastMood && weights[this.lastMood] && Object.keys(weights).length > 1) {
      weights[this.lastMood] *= 0.42;
    }

    const entries = Object.entries(weights);
    const sum = entries.reduce((s, [, w]) => s + w, 0);
    let r = Math.random() * sum;
    for (const [m, w] of entries) {
      r -= w;
      if (r <= 0) return m;
    }
    return entries[0][0];
  }

  /** Trigger a bubble popup. Soft ambient events obey a 5.5s cooldown; direct commands always pop immediately! */
  react(event, ctx = {}) {
    if (!this.el) return null;
    const isCmd = event === 'wear' || event === 'remove' || event === 'squish' || event === 'pose';
    const now = performance.now();
    if (!isCmd && now - this.lastSoftAt < 5200) return null;
    if (!isCmd) this.lastSoftAt = now;

    const ml = Math.max(ctx.ml || 0, ctx.footMl || 0);
    const mood = ctx.forceMood || this._chooseMood(event, ctx);
    this.lastMood = mood;

    let bucketKey = event;
    if (event === 'wear') bucketKey = ml >= 0.4 ? 'wear_dirty' : 'wear_clean';
    else if (event === 'remove') bucketKey = ml >= 0.4 ? 'remove_dirty' : 'remove_clean';

    // Occasional bespoke mirror-scene commentary!
    const useMirror = isCmd && ctx.scene === 'mirror' && Math.random() < 0.38 && LINES.mirror_extra[mood]?.length;
    const pool = useMirror
      ? LINES.mirror_extra[mood]
      : (LINES[bucketKey]?.[mood] || Object.values(LINES[bucketKey] || {})[0]);
    const item = this._pickFrom(pool, `${useMirror ? 'mirror_extra' : bucketKey}:${mood}`);
    if (!item) return null;

    this.show({ mood, emoji: item.emoji, line: item.line, duration: isCmd ? 3800 : 2800 });
    return { mood, flush: MOOD_META[mood]?.flush ?? 0.6 };
  }

  show({ mood = 'shy', emoji = '😳💦', line = '', duration = 3600 } = {}) {
    if (!this.el) return;
    const meta = MOOD_META[mood] || MOOD_META.shy;
    clearTimeout(this.timer);
    clearTimeout(this.hideTimer);

    this.el.hidden = false;
    this.el.classList.remove('out');
    this.el.innerHTML = `<div class="rx-card" data-mood="${mood}">`
      + `<span class="rx-spark rx-s1" aria-hidden="true">${meta.sparks[0]}</span>`
      + `<span class="rx-spark rx-s2" aria-hidden="true">${meta.sparks[1]}</span>`
      + `<span class="rx-emoji" aria-hidden="true">${emoji}</span>`
      + `<div class="rx-body"><span class="rx-tag">${meta.tag}</span><span class="rx-line">${line}</span></div>`
      + `</div>`;
    // Force reflow so repeat triggers cleanly replay the pop/shake animation
    void this.el.offsetWidth;
    this.el.classList.add('in');

    this.timer = setTimeout(() => {
      this.el.classList.remove('in');
      this.el.classList.add('out');
      this.hideTimer = setTimeout(() => {
        this.el.hidden = true;
        this.el.classList.remove('out');
      }, 280);
    }, duration);
  }

  hide() {
    if (!this.el) return;
    clearTimeout(this.timer);
    clearTimeout(this.hideTimer);
    this.el.hidden = true;
    this.el.classList.remove('in', 'out');
  }
}
