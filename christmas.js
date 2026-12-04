/* 圣诞季落雪，与卡牌和谜题的状态独立。 */
(() => {
  'use strict';

  const body = document.body;
  const gate = document.getElementById('gate');
  const modal = document.getElementById('modal');
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  // 累积和消融按数小时推进，雪花本身按自然速度飘落。
  const SEASONAL_SNOW_RATE = 1 / 2100;

  let canvas = null;
  let context = null;
  let rearCanvas = null;
  let rearContext = null;
  let bankCanvas = null;
  let bankContext = null;
  let cardEffects = null;
  let surfaces = null;
  let sceneObserver = null;
  let width = 0;
  let height = 0;
  let ground = null;
  let flakes = [];
  let sprites = [];
  let density = 0;
  let meltRate = 0;
  let cold = 0;
  let localHour = 0;
  let typicalCover = 0;
  let motionSeconds = 0;
  let frameId = 0;
  let lastFrame = 0;
  let nextLayout = 0;
  let surfaceSeconds = 0;
  let clock = 0;

  function isChristmas(date) {
    // 本地日期，12 月 18 日和次年 1 月 1 日均包含在内。
    const month = date.getMonth();
    const day = date.getDate();
    return (month === 11 && day >= 18) || (month === 0 && day === 1);
  }

  function scene() {
    if (gate?.isConnected && !gate.classList.contains('done')) return 'gate';
    return modal.classList.contains('hidden') ? 'gallery' : 'detail';
  }

  function placeCanvas() {
    // 地面积雪和远景留在最下面，近景随当前视图换层。
    const view = scene();
    const backdrop = view === 'gate' ? gate : body;
    const foreground = view === 'detail' ? modal : backdrop;
    if (rearCanvas.parentNode !== backdrop) backdrop.prepend(rearCanvas, bankCanvas);
    if (canvas.parentNode !== foreground) foreground.prepend(canvas);
    nextLayout = 0;
  }

  function makeCanvas(className) {
    const layer = document.createElement('canvas');
    layer.className = className;
    layer.setAttribute('aria-hidden', 'true');
    return layer;
  }

  function makeSprite(rotation) {
    // 雪粒和近处的雪晶先画一遍，动画帧只需绘制这些小图。
    const image = document.createElement('canvas');
    image.width = image.height = 32;
    const ink = image.getContext('2d');
    if (rotation === undefined) {
      const light = ink.createRadialGradient(16, 16, 1, 16, 16, 15);
      light.addColorStop(0, '#f6fcff');
      light.addColorStop(.57, '#e4f1fb');
      light.addColorStop(.81, 'rgba(144, 177, 211, .77)');
      light.addColorStop(1, 'rgba(173, 204, 234, 0)');
      ink.fillStyle = light;
      ink.fillRect(0, 0, 32, 32);
    } else {
      ink.translate(16, 16);
      ink.lineCap = 'round';
      traceChristmasCrystal(ink, 12, rotation);
      ink.lineWidth = 3.8;
      ink.strokeStyle = 'rgba(111, 161, 207, .69)';
      ink.stroke();
      ink.lineWidth = 1.9;
      ink.strokeStyle = '#f5fcff';
      ink.stroke();
    }
    return image;
  }

  function newFlake() {
    const depth = Math.random() ** 1.25;
    return {
      x: Math.random() * width,
      y: Math.random() * height,
      drift: Math.random() * 2 * Math.PI,
      radius: 1.12 + depth * 4.1,
      speed: 27 + depth * 57,
      opacity: .47 + depth * .43,
      sprite: depth > .69 ? 1 + Math.floor(Math.random() * (sprites.length - 1)) : 0,
      sticks: Math.random() < .72,
    };
  }

  function layout() {
    const view = scene();
    surfaces.layout(view, width, height);
    cardEffects.layout(view, width, height);
  }

  function paintSurfaces(simulated, elapsed) {
    surfaces.paint(simulated, elapsed, meltRate, body.dataset.mode === 'sakura', density);
  }

  function resizeSnow() {
    if (!context || !rearContext || !bankContext) return;
    const previousWidth = width;
    const previousHeight = height;
    width = Math.max(1, window.innerWidth);
    height = Math.max(1, window.innerHeight);
    const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
    const groundLimit = Math.round(Math.max(22, Math.min(54, height * (width <= 700 ? .043 : .062))));
    const bankHeight = groundLimit + 3;
    canvas.width = rearCanvas.width = bankCanvas.width = Math.ceil(width * ratio);
    canvas.height = rearCanvas.height = Math.ceil(height * ratio);
    bankCanvas.height = Math.ceil(bankHeight * ratio);
    bankCanvas.style.height = bankHeight + 'px';
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    rearContext.setTransform(ratio, 0, 0, ratio, 0, 0);
    bankContext.setTransform(ratio, 0, 0, ratio, 0, 0);

    // 缩放和手机键盘改变视口时，保留现有雪线和雪花，免得重排时突然清空。
    const columns = Math.max(12, Math.ceil(width / 19) + 1);
    const previous = ground;
    ground = new ChristmasSnowpack(columns, groundLimit, previous);
    if (!previous) ground.seed(typicalCover, 1.1);

    const count = Math.max(98, Math.min(360, Math.round(width * height / 4000)));
    flakes = Array.from({ length: count }, (_, i) => {
      const flake = flakes[i];
      if (!flake) return newFlake();
      flake.x *= width / previousWidth;
      flake.y *= height / previousHeight;
      return flake;
    });
    layout();
    paintSnow(0);
    paintBank();
    paintSurfaces(0, 0);
  }

  function paintSnow(seconds) {
    if (!ground) return;
    context.clearRect(0, 0, width, height);
    rearContext.clearRect(0, 0, width, height);
    const visible = density * flakes.length;
    const fall = .88 + cold * .28;
    const gust = 8 + Math.sin(motionSeconds * .51) * 16;

    for (let i = 0; i < visible; i++) {
      const flake = flakes[i];
      // 相邻两片分到前后两层，远景会被图鉴和卡面自然挡住。
      const front = i % 2 === 1;
      const painter = front ? context : rearContext;
      const weight = Math.min(1, (visible - i) / 5);
      const fromY = flake.y + flake.radius * .52;
      flake.drift += seconds * (1.45 - flake.radius * .125);
      flake.x += (gust + Math.sin(flake.drift) * (7 + flake.radius * 3.6)) * seconds;
      flake.y += flake.speed * fall * seconds;
      if (flake.x > width + 8) flake.x = -8;
      if (flake.x < -8) flake.x = width + 8;

      if (seconds) {
        const x = flake.x;
        const toY = flake.y + flake.radius * .52;
        const mass = (1.8 + flake.radius * 1.23) * weight * SEASONAL_SNOW_RATE;
        if (front) cardEffects.touch(x, fromY, toY, motionSeconds);
        const onLedge = front && flake.sticks && surfaces.land(x, fromY, toY, mass * .83);
        const onGround = toY >= height - ground.height(x / width);
        if (onLedge || onGround) {
          if (!onLedge && x >= 0 && x <= width) {
            ground.deposit(x / width, mass);
          }
          flake.y = -flake.radius - Math.random() * 24;
          flake.x = Math.random() * width;
        }
      }

      const r = flake.radius;
      painter.globalAlpha = weight * flake.opacity * (front ? 1 : .84);
      painter.drawImage(sprites[flake.sprite], flake.x - r, flake.y - r, r * 2, r * 2);
    }
    context.globalAlpha = 1;
    rearContext.globalAlpha = 1;
  }

  function paintBank() {
    if (ground) drawChristmasShelf(bankContext, width, ground.limit + 3.7, ground, body.dataset.mode === 'sakura', true);
  }

  function updateWeather() {
    // 晚间到清晨积雪较明显，午后只剩零星雪粒。
    const coldSnow = Math.max(0, Math.min(1, (cold - .14) / .64));
    density = .043 + .945 * coldSnow * coldSnow * (3 - 2 * coldSnow);
    meltRate = .10 + 2.48 * (1 - cold) ** 1.9;
  }

  function animate(time) {
    frameId = requestAnimationFrame(animate);
    const seconds = lastFrame ? Math.min((time - lastFrame) / 1000, .06) : 0;
    lastFrame = time;
    if (body.classList.contains('petals-still')) return;

    const weatherStep = seconds * SEASONAL_SNOW_RATE;
    motionSeconds += seconds;
    if (time >= nextLayout) {
      layout();
      nextLayout = time + 125;
    }
    paintSnow(seconds);
    ground?.settle(weatherStep, seconds, meltRate);
    paintBank();
    surfaceSeconds += seconds;
    if (surfaceSeconds >= .085) {
      paintSurfaces(surfaceSeconds * SEASONAL_SNOW_RATE, surfaceSeconds);
      surfaceSeconds = 0;
    }
    cardEffects.paintFrame(motionSeconds, localHour);
  }

  function syncMotion() {
    cancelAnimationFrame(frameId);
    lastFrame = 0;
    if (!canvas || document.hidden) return;
    updateWeather();

    if (motion.matches) {
      const snowfall = density;
      density = .34;
      if (ground?.line.every(depth => depth < 1)) ground.seed(typicalCover, 1.1);
      surfaces.fillIfBare(typicalCover);
      layout();
      paintSnow(0);
      paintBank();
      paintSurfaces(0, 0);
      cardEffects.paintStill(localHour, snowfall);
      return;
    }
    frameId = requestAnimationFrame(animate);
  }

  function startSnow() {
    canvas = makeCanvas('christmas-snow');
    rearCanvas = makeCanvas('christmas-snow-behind');
    bankCanvas = makeCanvas('christmas-bank');
    context = canvas.getContext('2d');
    rearContext = rearCanvas.getContext('2d');
    bankContext = bankCanvas.getContext('2d');
    if (context && rearContext && bankContext) sprites = [makeSprite(), makeSprite(0), makeSprite(.29), makeSprite(.73)];
    cardEffects = createChristmasCardEffects();
    body.classList.add('christmas');
    surfaces = createChristmasSurfaces(typicalCover);
    placeCanvas();
    resizeSnow();

    sceneObserver = new MutationObserver(() => {
      placeCanvas();
      if (motion.matches) syncMotion();
    });
    if (gate?.isConnected) sceneObserver.observe(gate, { attributes: true, attributeFilter: ['class'] });
    sceneObserver.observe(modal, { attributes: true, attributeFilter: ['class'] });
    sceneObserver.observe(body, { attributes: true, attributeFilter: ['data-mode'] });
  }

  function stopSnow() {
    sceneObserver?.disconnect();
    sceneObserver = null;
    canvas.remove();
    rearCanvas.remove();
    bankCanvas.remove();
    cardEffects.remove();
    surfaces.remove();
    canvas = null;
    rearCanvas = null;
    bankCanvas = null;
    context = null;
    rearContext = null;
    bankContext = null;
    cardEffects = null;
    surfaces = null;
    sprites = [];
    flakes = [];
    ground = null;
    motionSeconds = 0;
    nextLayout = 0;
    surfaceSeconds = 0;
    body.classList.remove('christmas');
  }

  function syncSeason() {
    const now = new Date();
    if (isChristmas(now)) {
      // 以浏览器本地时间计算，凌晨三点最冷、下午三点最暖。
      localHour = now.getHours() + now.getMinutes() / 60 + now.getSeconds() / 3600;
      cold = (1 + Math.cos((localHour - 3) * Math.PI / 12)) / 2;
      typicalCover = .53 + .34 * Math.cos((localHour - 7) * Math.PI / 12);
      if (!canvas) startSnow();
    } else if (canvas) {
      stopSnow();
    }
    syncMotion();

    // 对齐整分钟，跨过圣诞季的起止午夜时页面内也会生效。
    const nextMinute = Math.floor(now.getTime() / 60000) * 60000 + 60000;
    clearTimeout(clock);
    clock = setTimeout(syncSeason, Math.max(0, nextMinute - Date.now()));
  }

  window.addEventListener('resize', resizeSnow);
  window.addEventListener('scroll', () => {
    if (!surfaces) return;
    nextLayout = Math.min(nextLayout, performance.now() + 28);
  }, { passive: true });
  window.addEventListener('pageshow', event => { if (event.persisted) syncSeason(); });
  document.addEventListener('visibilitychange', syncSeason);
  motion.addEventListener('change', syncMotion);
  syncSeason();
})();
