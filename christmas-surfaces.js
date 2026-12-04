/* 底部、组件和字沿共用雪层。记录落点，再把雪向两侧摊开。 */
class ChristmasSnowpack {
  constructor(columns, limit, previous = null) {
    this.limit = limit;
    this.depth = new Float32Array(columns);
    this.next = new Float32Array(columns);
    this.line = new Float32Array(columns);
    if (previous) {
      for (let i = 0; i < columns; i++) {
        const x = i / (columns - 1);
        this.depth[i] = Math.min(limit, previous.sample(previous.depth, x));
        this.line[i] = Math.min(limit, previous.height(x));
      }
    }
  }

  sample(values, fraction) {
    const x = Math.max(0, Math.min(1, fraction)) * (values.length - 1);
    const i = Math.floor(x);
    return values[i] + ((values[i + 1] ?? values[i]) - values[i]) * (x - i);
  }

  height(fraction) { return this.sample(this.line, fraction); }

  deposit(fraction, mass) {
    const x = Math.max(0, Math.min(1, fraction)) * (this.depth.length - 1);
    const from = Math.max(0, Math.floor(x) - 1);
    const to = Math.min(this.depth.length - 1, Math.floor(x) + 2);
    for (let i = from; i <= to; i++) {
      const weight = Math.max(0, 1 - Math.abs(i - x) / 1.65);
      this.depth[i] = Math.min(this.limit, this.depth[i] + mass * weight);
    }
  }

  seed(cover, offset = 0) {
    for (let i = 0; i < this.depth.length; i++) {
      const x = i / (this.depth.length - 1);
      const shape = .72 + .15 * Math.sin(x * 13 + offset) + .09 * Math.sin(x * 28 - offset * .7);
      this.line[i] = this.depth[i] = this.limit * cover * shape;
    }
  }

  settle(simulated, elapsed, meltRate, snowfall = 0, drift = null) {
    const soften = 1 - Math.exp(-1.45 * simulated);
    const follow = 1 - Math.exp(-5.2 * elapsed);
    const melt = meltRate * simulated;
    const fresh = snowfall * simulated;
    for (let i = 0; i < this.depth.length; i++) {
      const here = this.depth[i];
      const nearby = ((this.depth[i - 1] ?? here) + (this.depth[i + 1] ?? here)) * .5;
      this.next[i] = Math.min(this.limit, Math.max(0, here + (nearby - here) * soften - melt + fresh * (drift?.[i] ?? 1)));
      this.line[i] += (this.next[i] - this.line[i]) * follow;
    }
    const previous = this.depth;
    this.depth = this.next;
    this.next = previous;
  }
}

function drawChristmasShelf(context, width, base, pack, sakura, ground = false) {
  context.clearRect(0, 0, width, base + 2);
  const peak = Math.max(...pack.line);
  if (peak < .36) return;
  const last = pack.line.length - 1;
  const step = width / last;
  // 圆角边缘只留些粉雪，主要雪量落在平的那一段。
  const crest = i => base - pack.line[i] * (ground || (i > 0 && i < last) ? 1 : .18);
  context.beginPath();
  context.moveTo(0, crest(0));
  for (let i = 0; i < last; i++) {
    const here = crest(i);
    context.quadraticCurveTo(i * step, here, (i + .5) * step, (here + crest(i + 1)) * .5);
  }
  context.lineTo(width, crest(last));
  context.lineTo(width, base + .35);
  context.lineTo(0, base + .35);
  context.closePath();

  const fill = context.createLinearGradient(0, base - peak, 0, base + 1);
  fill.addColorStop(0, '#fcfeff');
  fill.addColorStop(.52, sakura ? '#f3eefa' : '#e8f3fc');
  fill.addColorStop(1, sakura ? '#bfacce' : '#9cb8d4');
  context.fillStyle = fill;
  context.fill();
  if (!ground && peak < 1.6) return;

  // 雪里的亮砂跟着轮廓升降，位置固定，减少闪烁。
  context.save();
  context.clip();
  context.fillStyle = 'rgba(255, 255, 255, .66)';
  for (let i = 1; i < last; i++) {
    const depth = (pack.line[i - 1] + pack.line[i]) * .5;
    if (depth < (ground ? 5 : 2.2)) continue;
    const x = (i - .88 + (i * 7 % 13) / 17) * step;
    const y = base - depth * (.31 + (i * 11 % 17) / 27);
    context.fillRect(x, y, 1 + i % 3 * .23, 1);
  }
  context.restore();
}

function createChristmasSurfaces(startingCover) {
  const shelves = [];
  let visible = [];
  let titleKey = '';
  let titleMask = [];
  const title = document.querySelector('.hero h1');
  const modalBody = document.querySelector('#modal .modal-body');
  const text = [...title.childNodes].find(node => node.nodeType === Node.TEXT_NODE);
  const baseline = document.createElement('span');
  baseline.className = 'christmas-title-baseline';
  baseline.setAttribute('aria-hidden', 'true');
  title.appendChild(baseline);
  const glyphInk = document.createElement('canvas');
  const glyphContext = glyphInk.getContext('2d', { willReadFrequently: true });
  const run = document.createRange();

  function attach(anchor, limit, inset, scene, host = anchor) {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) return;
    canvas.className = 'christmas-ledge';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.width = canvas.height = 1;
    host.appendChild(canvas);
    const pack = new ChristmasSnowpack(scene === 'title' ? 54 : 19, limit);
    const variation = shelves.length * 1.91;
    pack.seed(startingCover, variation);
    const drift = anchor.closest('#grid') ? Float32Array.from(pack.depth, (_, i) => (
      .94 + .20 * Math.sin(i * .51 + variation) + .09 * Math.sin(i * 1.48 - variation)
    )) : null;
    shelves.push({ anchor, host, limit, inset, scene, canvas, context, pack, drift, catching: false });
  }

  attach(title, 9, 0, 'title');
  // 已进入图鉴的页面也可能跨入圣诞季，此时密码面板已移除。
  const gatePanel = document.getElementById('gate-panel');
  if (gatePanel) attach(gatePanel, 14, .10, 'gate');
  attach(document.getElementById('search'), 11, .06, 'gallery', document.querySelector('.toolbar'));
  attach(document.getElementById('transform-all'), 10, .12, 'gallery');
  attach(document.getElementById('search-dock'), 8, .08, 'gallery');
  for (const tab of document.querySelectorAll('.drawer-tab')) attach(tab, 7, .11, 'gallery');
  for (const card of document.querySelectorAll('#grid .flip-inner')) attach(card, 9, .085, 'gallery');
  attach(document.querySelector('.modal-card .flip-inner'), 10, .08, 'detail');

  function prepareCanvas(shelf, left, top, width, height, scale) {
    const pixelWidth = Math.ceil(width * scale);
    const pixelHeight = Math.ceil(height * scale);
    if (shelf.canvas.width !== pixelWidth || shelf.canvas.height !== pixelHeight) {
      shelf.canvas.width = pixelWidth;
      shelf.canvas.height = pixelHeight;
      shelf.context.setTransform(scale, 0, 0, scale, 0, 0);
    }
    const placement = left + 'px,' + top + 'px,' + width + 'px,' + height + 'px';
    if (shelf.placement !== placement) {
      shelf.placement = placement;
      Object.assign(shelf.canvas.style, { left: left + 'px', top: top + 'px', width: width + 'px', height: height + 'px' });
    }
  }

  function positionTitle(shelf, rect, scale) {
    if (!glyphContext || !text) return null;
    run.selectNodeContents(text);
    const letters = run.getBoundingClientRect();
    if (!letters.width) return null;
    const margin = 13;
    const width = Math.ceil(letters.width) + margin * 2;
    const height = Math.ceil(letters.height) + margin * 2;
    const top = letters.top - margin;
    const left = letters.left - margin;
    const font = getComputedStyle(title);
    const fontString = font.fontWeight + ' ' + font.fontSize + ' ' + font.fontFamily;
    const key = [fontString, font.letterSpacing, width, height].join('|');
    if (key !== titleKey) {
      titleKey = key;
      glyphInk.width = width;
      glyphInk.height = height;
      glyphContext.font = fontString;
      glyphContext.textBaseline = 'alphabetic';
      const base = baseline.getBoundingClientRect().top - top;
      const characters = Array.from(text.textContent);
      let index = 0;
      const glyphRects = characters.map(character => {
        run.setStart(text, index);
        index += character.length;
        run.setEnd(text, index);
        return run.getBoundingClientRect();
      });
      const lastTop = glyphRects.at(-1).top;
      for (const [i, character] of characters.entries()) {
        const part = glyphRects[i];
        glyphContext.fillText(character, part.left - left, base + part.top - lastTop);
      }
      // 读取实际字体的 alpha，空白和字间隙会让雪直接穿过去。
      const pixels = glyphContext.getImageData(0, 0, width, height).data;
      titleMask = new Int16Array(width).fill(-1);
      for (let x = 0; x < width; x++) {
        for (let y = 0; y < height - 1; y++) {
          if (pixels[(y * width + x) * 4 + 3] < 93 || pixels[((y + 1) * width + x) * 4 + 3] < 63) continue;
          titleMask[x] = y;
          break;
        }
      }
    }
    prepareCanvas(shelf, left - rect.left, top - rect.top, width, height, scale);
    shelf.paintWidth = width;
    shelf.paintHeight = height;
    return { left, top, width };
  }

  function paintTitle(shelf, sakura) {
    const drawing = shelf.context;
    const width = shelf.paintWidth;
    drawing.clearRect(0, 0, width, shelf.paintHeight);
    for (let i = 0; i < width; i++) {
      const ridge = titleMask[i];
      if (ridge < 0) continue;
      const depth = shelf.pack.height(i / (width - 1));
      if (depth < .52) continue;
      const prior = titleMask[i - 1];
      const next = titleMask[i + 1];
      const feather = .52 + (prior >= 0 && Math.abs(prior - ridge) <= 3 ? .24 : 0)
        + (next >= 0 && Math.abs(next - ridge) <= 3 ? .24 : 0);
      const powder = depth * feather;
      drawing.fillStyle = sakura ? '#fffaff' : '#f8fdff';
      drawing.fillRect(i, ridge - powder - .24, 1.08, powder + .66);
      drawing.fillStyle = sakura ? 'rgba(161, 131, 185, .62)' : 'rgba(105, 150, 197, .63)';
      drawing.fillRect(i, ridge - .48, 1.08, .8);
    }
  }

  function positionSnowman(shelf) {
    const { host, pack } = shelf;
    const toolbar = host.matches('.toolbar');
    const from = toolbar ? .055 : .57;
    // 雪人只在搜索框靠左的雪堆间择位，给上方的居中标题留空。
    const to = toolbar ? (window.innerWidth <= 700 ? .125 : .215) : .89;
    let foot = shelf.footing ?? (from + to) * .5;
    if (pack.height(foot) < shelf.limit * .23) {
      for (let x = from; x <= to; x += .04) {
        if (pack.height(x) > pack.height(foot)) foot = x;
      }
    }
    shelf.footing = foot;
    host.style.setProperty('--christmas-snowman-left', (shelf.paintLeft + shelf.paintWidth * foot - 16).toFixed(2) + 'px');
    host.style.setProperty('--christmas-snowman-depth', (pack.height(foot) / shelf.limit).toFixed(3));
  }

  return {
    layout(scene, width, height) {
      const scale = Math.min(2, window.devicePixelRatio || 1);
      visible = [];
      for (const shelf of shelves) {
        shelf.catching = false;
        if (shelf.scene !== scene && !(scene === 'gallery' && shelf.scene === 'title')) continue;
        if (shelf.scene === 'detail') {
          shelf.canvas.hidden = modalBody.dataset.card === 'The Hope';
          if (shelf.canvas.hidden) continue;
        }
        const { anchor, host, inset, limit } = shelf;
        const rect = anchor.getBoundingClientRect();
        const margin = shelf.drift ? 220 : 0;
        if (rect.width < 8 || rect.top > height + limit + margin || rect.bottom < 0 || rect.right < 0 || rect.left > width) continue;
        if (shelf.scene === 'title') {
          shelf.rect = positionTitle(shelf, rect, scale);
          if (shelf.rect) {
            shelf.catching = true;
            visible.push(shelf);
          }
          continue;
        }
        const insetPx = Math.round(anchor.offsetWidth * inset);
        const left = (anchor === host ? 0 : anchor.offsetLeft) + insetPx;
        const top = (anchor === host ? 0 : anchor.offsetTop) - limit - 1;
        const paintWidth = Math.max(1, anchor.offsetWidth - insetPx * 2);
        shelf.paintLeft = left;
        shelf.paintWidth = paintWidth;
        prepareCanvas(shelf, left, top, paintWidth, limit + 4, scale);
        shelf.rect = { left: rect.left + rect.width * inset, top: rect.top, width: rect.width * (1 - 2 * inset) };
        shelf.catching = rect.top >= 0 && rect.top <= height;
        visible.push(shelf);
      }
    },
    land(x, fromY, toY, mass) {
      let hit = null;
      let hitY = Infinity;
      for (const shelf of visible) {
        if (!shelf.catching) continue;
        const { rect, pack } = shelf;
        const fraction = (x - rect.left) / rect.width;
        if (fraction < 0 || fraction >= 1) continue;
        const ridge = shelf.scene === 'title' ? titleMask[Math.floor(x - rect.left)] : 0;
        if (ridge < 0) continue;
        const y = rect.top + ridge - pack.height(fraction);
        if (fromY <= y && toY >= y && y < hitY) {
          hit = shelf;
          hitY = y;
        }
      }
      if (!hit) return false;
      const { rect, pack } = hit;
      pack.deposit((x - rect.left) / rect.width, mass * (hit.scene === 'title' ? .62 : 1));
      return true;
    },
    paint(simulated, elapsed, melt, sakura, snowfall) {
      // 离开视口的牌仍接收同一场雪，只在看得见时改用真实雪粒的落点。
      const ambient = Math.max(0, snowfall - .075) * .35;
      for (const shelf of shelves) {
        const incoming = shelf.drift && !shelf.catching ? ambient : 0;
        shelf.pack.settle(simulated, elapsed, melt * .27, incoming, shelf.drift);
      }
      for (const shelf of visible) {
        if (shelf.scene === 'title') paintTitle(shelf, sakura);
        else drawChristmasShelf(shelf.context, shelf.paintWidth, shelf.limit + 1, shelf.pack, sakura);
        if (shelf.host.matches('.gate-panel, .toolbar')) positionSnowman(shelf);
      }
    },
    fillIfBare(cover) {
      for (const [i, shelf] of shelves.entries()) {
        if (Math.max(...shelf.pack.line) < .7) shelf.pack.seed(cover, i * 1.91);
      }
    },
    remove() {
      baseline.remove();
      for (const shelf of shelves) {
        shelf.canvas.remove();
        shelf.host.style.removeProperty('--christmas-snowman-depth');
        shelf.host.style.removeProperty('--christmas-snowman-left');
      }
    },
  };
}
