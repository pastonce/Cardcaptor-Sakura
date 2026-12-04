/* 给雪粒贴图描出六瓣晶枝。 */
function traceChristmasCrystal(context, radius, rotation = 0) {
  context.beginPath();
  for (let arm = 0; arm < 6; arm++) {
    const angle = rotation + arm * Math.PI / 3;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    context.moveTo(0, 0);
    context.lineTo(x, y);
    context.moveTo(x * .58, y * .58);
    context.lineTo(x * .81 - y * .22, y * .81 + x * .22);
    context.moveTo(x * .58, y * .58);
    context.lineTo(x * .81 + y * .22, y * .81 - x * .22);
  }
}

function createChristmasCardEffects() {
  const W = 144;
  const H = 324;
  const powers = new Set(['snow', 'freeze']);
  const types = new Map([
    ['The Watery', 'water'], ['The Rain', 'rain'], ['The Snow', 'snow'], ['The Freeze', 'freeze'],
  ]);
  const textures = new Map();

  function ease(value) {
    const t = Math.max(0, Math.min(1, value));
    return t * t * (3 - 2 * t);
  }

  function iceAtHour(hour) {
    // 同一个结冰进度往返，黎明最厚，白天先退冰再散雾。
    const cold = .5 + .5 * Math.cos((hour - 5.2) * Math.PI / 12);
    return ease((cold - .14) / .75);
  }

  function grain(x, y, seed) {
    let bits = Math.imul(x + seed, 0x1f123bb5) ^ Math.imul(y - seed, 0x5f356495);
    bits = Math.imul(bits ^ (bits >>> 16), 0x45d9f3b);
    return ((bits ^ (bits >>> 13)) >>> 0) / 2 ** 32;
  }

  function cloud(x, y, seed) {
    const i = Math.floor(x);
    const j = Math.floor(y);
    const u = ease(x - i);
    const v = ease(y - j);
    const top = grain(i, j, seed) * (1 - u) + grain(i + 1, j, seed) * u;
    const bottom = grain(i, j + 1, seed) * (1 - u) + grain(i + 1, j + 1, seed) * u;
    return top * (1 - v) + bottom * v;
  }

  function iceBranches(seed, water) {
    const branches = [];

    function branch(x, y, angle, length, start) {
      const dx = Math.cos(angle) * length;
      const dy = Math.sin(angle) * length;
      branches.push({ x, y, dx, dy, start, span: .22 + length * .0046 });
      return { dx, dy };
    }

    function fern(x, y, angle, order, end) {
      const length = 22 + grain(order, 5, seed) * 45;
      const start = end ? .06 : .15;
      const tilt = angle + (grain(order, 2, seed) - .5) * .92;
      const stem = branch(x, y, tilt, length, start);

      for (let i = 1; i <= 4; i++) {
        const at = i * .165;
        const originX = x + stem.dx * at;
        const originY = y + stem.dy * at;
        for (const side of [-1, 1]) {
          const direction = tilt + side * (Math.PI / 3 + grain(order, i * side, seed) * .19);
          const extent = length * (.45 - i * .058) * (.82 + grain(order, i, seed) * .43);
          const born = start + at * .39;
          const leaf = branch(originX, originY, direction, extent, born);
          branch(originX + leaf.dx * .54, originY + leaf.dy * .54, direction - side * .73, extent * .45, born + .11);
        }
      }
    }

    for (let i = 0; i < 10; i++) {
      const y = (i / 9) * H;
      fern(-5, y + (grain(i, 3, seed) - .5) * 19, 0, i, false);
      fern(W + 5, y + (grain(i, 4, seed) - .5) * 19, Math.PI, i + 10, false);
    }
    for (let i = 0; i < 5; i++) {
      const x = i * W / 4;
      fern(x, water ? H + 5 : -5, water ? -Math.PI / 2 : Math.PI / 2, i + 20, true);
    }
    return branches;
  }

  function makeGlass(type) {
    const water = type === 'water';
    const seed = water ? 37 : 71;
    const canvas = document.createElement('canvas');
    const width = 96;
    const height = 216;
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    const pixels = context.createImageData(width, height);
    const haze = new Float32Array(width * height);
    const onset = new Float32Array(haze.length);
    const crystal = new Float32Array(haze.length);

    // 雾纹和冰的生长顺序都固定。相同的进度始终得到同一幅玻璃纹理。
    for (let y = 0; y < height; y++) {
      const v = y / (height - 1);
      for (let x = 0; x < width; x++) {
        const u = x / (width - 1);
        const i = y * width + x;
        const faint = grain(x, y, seed);
        const border = Math.min(u, 1 - u, v * 1.9, (1 - v) * 1.9) * 2;
        const patch = cloud(x / 21, y / 28, seed) * .58
          + cloud(x / 8, y / 11, seed + 1) * .29 + cloud(x / 3.6, y / 4.6, seed + 2) * .13;
        haze[i] = .10 + .36 * patch + .09 * (1 - border) + .055 * faint;
        onset[i] = Math.max(.025, .10 + .67 * border + .31 * (patch - .46) - .085 * (water ? v : 1 - v));
        crystal[i] = (.36 + .31 * patch + .13 * faint) * (.80 - .42 * border);
        pixels.data[i * 4] = 210 + patch * 31 + faint * 12;
        pixels.data[i * 4 + 1] = 229 + patch * 18 + faint * 7;
        pixels.data[i * 4 + 2] = 243 + patch * 9 + faint * 3;
      }
    }

    return { canvas, context, pixels, haze, onset, crystal, branches: iceBranches(seed, water), amount: -1 };
  }

  function prepareGlass(type, amount) {
    let glass = textures.get(type);
    if (!glass) {
      glass = makeGlass(type);
      textures.set(type, glass);
    }
    if (glass.amount === amount) return glass;
    glass.amount = amount;
    glass.mist = ease((amount - .018) / .43);
    glass.frost = ease((amount - .28) / .69);

    const { pixels, haze, onset, crystal, mist, frost } = glass;
    for (let i = 0; i < haze.length; i++) {
      const clouded = haze[i] * mist * (1 - frost * .54);
      const frozen = crystal[i] * ease((frost - onset[i]) / .25);
      pixels.data[i * 4 + 3] = 255 * (1 - (1 - clouded) * (1 - frozen));
    }
    glass.context.putImageData(pixels, 0, 0);
    return glass;
  }

  function paintGlass(layer, amount) {
    if (Math.abs(amount - layer.ice) < .0017 && (amount > .002 || layer.ice <= .002)) return;
    layer.ice = amount;
    for (const { context } of layer.glassSides) context.clearRect(0, 0, W, H);
    if (amount <= .002) {
      layer.frame.classList.remove('christmas-fogged');
      layer.frame.style.removeProperty('--christmas-glass-blur');
      return;
    }

    const glass = prepareGlass(layer.type, amount);
    const { frost, mist } = glass;
    const [surface, ...otherSides] = layer.glassSides;
    const { context } = surface;
    layer.frame.classList.add('christmas-fogged');
    layer.frame.style.setProperty('--christmas-glass-blur', (.59 * mist + .40 * frost).toFixed(2) + 'px');
    context.drawImage(glass.canvas, 0, 0, W, H);

    if (frost >= .07) {
      context.save();
      context.lineCap = 'round';
      context.beginPath();
      // 晶枝从同一端长出和退回，保持解冻时的走向与冻结时吻合。
      for (const { x, y, dx, dy, start, span } of glass.branches) {
        const length = ease((frost - start) / span);
        if (!length) continue;
        context.moveTo(x, y);
        context.lineTo(x + dx * length, y + dy * length);
      }
      context.globalAlpha = ease(frost * 1.33);
      context.strokeStyle = 'rgba(115, 171, 212, .44)';
      context.lineWidth = 1.6;
      context.stroke();
      context.strokeStyle = 'rgba(247, 254, 255, .91)';
      context.lineWidth = .76;
      context.stroke();
      context.restore();
    }

    // 正反面共用同一帧霜纹和模糊，翻面时接着当前的冻融进度。
    for (const side of otherSides) side.context.drawImage(surface.canvas, 0, 0, W, H);
  }

  function createLayer(host, turningCard = host) {
    const frame = turningCard.querySelector('.flip-inner');
    return { host, frame, glassSides: [], type: null, until: 0, since: 0, ice: -1, brightness: '' };
  }

  function setGlow(layer, power) {
    const next = power >= .001 ? power.toFixed(3) : '';
    if (layer.brightness === next) return;
    layer.brightness = next;
    layer.frame.classList.toggle('christmas-glow-active', !!next);
    if (next) layer.frame.style.setProperty('--christmas-glow-power', next);
    else layer.frame.style.removeProperty('--christmas-glow-power');
  }

  function mount(layer, type) {
    if (layer.type === type) return;
    for (const { canvas } of layer.glassSides) canvas.remove();
    layer.glassSides = [];
    layer.frame.classList.remove('christmas-glow-active', 'christmas-fogged');
    layer.frame.style.removeProperty('--christmas-glow-power');
    layer.frame.style.removeProperty('--christmas-glass-blur');
    delete layer.frame.dataset.christmasGlow;
    layer.type = type;
    layer.until = 0;
    layer.brightness = '';
    layer.ice = -1;
    if (!type) return;

    if (powers.has(type)) {
      layer.frame.dataset.christmasGlow = type;
      return;
    }

    for (const face of layer.frame.querySelectorAll('.flip-face')) {
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d');
      if (!context) continue;
      canvas.className = 'christmas-card-effect';
      canvas.setAttribute('aria-hidden', 'true');
      canvas.width = W * 2;
      canvas.height = H * 2;
      context.setTransform(2, 0, 0, 2, 0, 0);
      face.appendChild(canvas);
      layer.glassSides.push({ canvas, context });
    }
  }

  const grid = [...document.querySelectorAll('#grid [data-card]')]
    .filter(card => types.has(card.dataset.card))
    .map(card => createLayer(card));
  for (const layer of grid) mount(layer, types.get(layer.host.dataset.card));
  const modal = document.getElementById('modal');
  const modalBody = modal.querySelector('.modal-body');
  const detail = createLayer(modalBody, modalBody.querySelector('.modal-card'));
  const all = [...grid, detail];
  let visible = [];
  let lastPaint = -Infinity;
  let ice = 0;
  let still = false;
  let snowy = false;

  function refreshDetail() {
    const type = modal.classList.contains('hidden') ? null : types.get(modalBody.dataset.card) ?? null;
    mount(detail, type);
    if (powers.has(type)) {
      if (still && snowy) setGlow(detail, .93);
    } else if (detail.glassSides.length) {
      paintGlass(detail, ice);
    }
  }

  const observer = new MutationObserver(refreshDetail);
  observer.observe(modal, { attributes: true, attributeFilter: ['class'] });
  observer.observe(modalBody, { attributes: true, attributeFilter: ['data-card'] });
  refreshDetail();

  function stopHiddenGlows() {
    if (!document.hidden) return;
    for (const layer of all) if (powers.has(layer.type)) setGlow(layer, 0);
  }
  document.addEventListener('visibilitychange', stopHiddenGlows);

  function updateIce(hour) {
    ice = iceAtHour(hour);
    for (const layer of all) if (layer.glassSides.length) paintGlass(layer, ice);
  }

  return {
    layout(scene, width, height) {
      const candidates = scene === 'detail' ? [detail] : scene === 'gallery' ? grid : [];
      visible = [];
      for (const layer of candidates) {
        if (!powers.has(layer.type)) continue;
        // 用翻牌按钮或弹窗卡座判定范围，翻到侧边时也不中断呼吸。
        const rect = layer.frame.parentElement.getBoundingClientRect();
        if (rect.width < 10 || rect.right < 0 || rect.bottom < 0 || rect.left > width || rect.top > height) continue;
        visible.push({ layer, rect });
      }
    },
    touch(x, fromY, toY, time) {
      for (const { layer, rect } of visible) {
        const edge = rect.top - 9;
        if (x < rect.left || x > rect.right || fromY > edge || toY < edge) continue;
        // 雪粒触边唤醒一整圈光，接续的雪只延长持续时间。
        if (time >= layer.until) layer.since = time;
        layer.until = time + 6.2;
      }
    },
    paintFrame(time, hour) {
      still = false;
      if (time - lastPaint < 1 / 32) return;
      lastPaint = time;
      updateIce(hour);
      for (const layer of all) {
        if (!powers.has(layer.type)) continue;
        const onScreen = visible.some(entry => entry.layer === layer);
        const power = onScreen ? ease((time - layer.since + .09) / .35) * ease((layer.until - time) / .92) : 0;
        setGlow(layer, power);
      }
    },
    paintStill(hour, snowfall) {
      still = true;
      snowy = snowfall > .16;
      updateIce(hour);
      for (const layer of all) if (powers.has(layer.type)) setGlow(layer, snowy ? .93 : 0);
    },
    remove() {
      observer.disconnect();
      document.removeEventListener('visibilitychange', stopHiddenGlows);
      for (const layer of all) mount(layer, null);
    },
  };
}
