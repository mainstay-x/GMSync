"use strict";

// Cena da tela de login: um guindaste ergue o prédio andar por andar, em ciclo.
(function () {
  const screen = document.querySelector("#loginScreen");
  const canvas = document.querySelector("#loginScene");
  const ctx = canvas?.getContext("2d");
  if (!ctx) return;

  const FLOORS = 10;
  const FLOOR_TIME = 2.3; // segundos para içar cada andar
  const HOLD_TIME = 5;
  const FADE_TIME = 1;
  const BUILD_TIME = FLOORS * FLOOR_TIME;
  const CYCLE = BUILD_TIME + HOLD_TIME + FADE_TIME;
  const GOLD = "189,167,128";
  const LIGHT = "255,224,163";
  const still = matchMedia("(prefers-reduced-motion: reduce)");

  const clamp01 = (v) => Math.min(1, Math.max(0, v));
  const ease = (v) => { const t = clamp01(v); return t * t * (3 - 2 * t); };
  const mix = (a, b, t) => a + (b - a) * t;
  const noise = (n) => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v); };

  let width = 0, stage = 0, height = 0, wide = true, frame = 0, began = 0;
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };

  function resize() {
    const ratio = Math.min(devicePixelRatio || 1, 2);
    wide = innerWidth > 900;
    width = screen.clientWidth;
    stage = wide ? screen.querySelector(".login-panel").offsetWidth : width; // área da obra
    height = innerHeight;
    canvas.style.width = width + "px";
    canvas.style.height = height + "px";
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  }
  function line(x1, y1, x2, y2, alpha, size = 1) {
    ctx.strokeStyle = `rgba(${GOLD},${alpha})`;
    ctx.lineWidth = size;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  }

  function skyline(ground, time) {
    const shift = pointer.x * -6;
    const calm = (x) => (wide ? .3 + .7 * ease((x - stage * .3) / (stage * .25)) : 1); // discreto atrás dos textos
    for (let i = 0, x = -20; x < width + 20; i++) {
      const w = 44 + noise(i + 1) * 46, h = height * (.07 + noise(i + 9) * .15), k = calm(x);
      const grown = h * ease((time - i * .09) / 1.6);
      ctx.fillStyle = `rgba(${GOLD},${.05 * k})`;
      ctx.fillRect(x + shift, ground - grown, w, grown);
      ctx.strokeStyle = `rgba(${GOLD},${.16 * k})`;
      ctx.lineWidth = 1;
      ctx.strokeRect(x + shift, ground - grown, w, grown);
      for (let row = 0; row < Math.floor((grown - 14) / 16); row++) {
        for (let col = 0; col < Math.floor((w - 12) / 13); col++) {
          const seed = i * 53 + row * 7 + col * 3;
          if (noise(seed) < .62) continue;
          const glow = .1 + .22 * (.5 + .5 * Math.sin(time * (.4 + noise(seed + 2)) + seed));
          ctx.fillStyle = `rgba(${LIGHT},${glow * k})`;
          ctx.fillRect(x + shift + 8 + col * 13, ground - grown + 10 + row * 16, 5, 7);
        }
      }
      x += w + 6 + noise(i + 4) * 14;
    }
  }

  function floor(x, y, w, h, index, lit, time, alpha) {
    ctx.fillStyle = `rgba(37,39,40,${.72 * alpha})`;
    ctx.fillRect(x, y, w, h);
    line(x - 4, y, x + w + 4, y, .95 * alpha, 2);
    line(x, y, x, y + h, .6 * alpha);
    line(x + w, y, x + w, y + h, .6 * alpha);
    const count = 5, gap = 6, size = (w - gap * (count + 1)) / count;
    for (let k = 0; k < count; k++) {
      const seed = index * 11 + k * 5;
      const on = lit * (noise(seed) > .3 ? 1 : .22) * (.8 + .2 * Math.sin(time * (.6 + noise(seed + 1)) + seed));
      const wx = x + gap + k * (size + gap);
      ctx.fillStyle = `rgba(${LIGHT},${(.07 + .68 * on) * alpha})`;
      ctx.fillRect(wx, y + 7, size, h - 12);
      ctx.strokeStyle = `rgba(${GOLD},${.35 * alpha})`;
      ctx.lineWidth = 1;
      ctx.strokeRect(wx, y + 7, size, h - 12);
    }
  }

  function site(ground, time) {
    const cycle = time % CYCLE;
    const alpha = (1 - ease((cycle - BUILD_TIME - HOLD_TIME) / FADE_TIME)) * ease(cycle / .8);
    const fh = Math.min(30, height * .029), tw = Math.min(132, stage * .3);
    const x = stage * (wide ? .84 : .56) - tw / 2 + pointer.x * 8;
    const mast = x + tw + 22, jib = ground - fh * (FLOORS + 2.3), pick = x - 34;
    const building = Math.min(FLOORS, Math.floor(cycle / FLOOR_TIME));
    const part = building < FLOORS ? (cycle % FLOOR_TIME) / FLOOR_TIME : 1;
    const party = ease((cycle - BUILD_TIME) / 1.4);

    if (party > 0) {
      const glow = ctx.createRadialGradient(x + tw / 2, ground - fh * 5, 10, x + tw / 2, ground - fh * 5, fh * 10);
      glow.addColorStop(0, `rgba(${LIGHT},${.2 * party * alpha})`);
      glow.addColorStop(1, `rgba(${LIGHT},0)`);
      ctx.fillStyle = glow;
      ctx.fillRect(x - fh * 7, ground - fh * 16, tw + fh * 14, fh * 17);
    }
    for (let i = 0; i < building; i++) {
      const settled = ease((cycle - (i + 1) * FLOOR_TIME) / 1.1);
      floor(x, ground - fh * (i + 1), tw, fh, i, settled * mix(.5, 1, party), time, alpha);
    }

    // Guindaste
    const top = jib - 26, mw = 9;
    line(mast, ground, mast, top, .7); line(mast + mw, ground, mast + mw, top, .7);
    for (let y = ground, k = 0; y > jib; y -= mw * 1.5, k++) {
      line(k % 2 ? mast + mw : mast, y, k % 2 ? mast : mast + mw, Math.max(jib, y - mw * 1.5), .35);
    }
    const tip = pick - 18, tail = mast + 34;
    line(tip, jib, tail, jib, .85, 1.5); line(tip, jib - 7, tail, jib - 7, .4);
    for (let k = tip; k < mast; k += 12) line(k, jib, k + 6, jib - 7, .3);
    line(mast + mw / 2, top, tip + 20, jib - 7, .4); line(mast + mw / 2, top, tail, jib - 7, .4);
    ctx.fillStyle = `rgba(${GOLD},.6)`;
    ctx.fillRect(tail - 14, jib, 12, 12);
    ctx.fillStyle = `rgba(${LIGHT},${.35 + .65 * Math.pow(.5 + .5 * Math.sin(time * 2.6), 3)})`;
    ctx.beginPath(); ctx.arc(mast + mw / 2, top - 3, 2.6, 0, 7); ctx.fill();

    // Içamento: sobe, corre até o prédio, desce e volta
    const center = x + tw / 2, high = jib + fh * .75, target = ground - fh * (building + 1);
    let hook = center, y = high, load = false;
    if (building < FLOORS) {
      if (part < .3) { hook = pick; y = mix(ground - fh, high, ease(part / .3)); load = true; }
      else if (part < .55) { hook = mix(pick, center, ease((part - .3) / .25)); load = true; }
      else if (part < .78) { y = mix(high, target, ease((part - .55) / .23)); load = true; }
      else { const back = ease((part - .78) / .22); hook = mix(center, pick, back); y = part < .89 ? mix(target, high, ease((part - .78) / .11)) : mix(high, ground - fh, ease((part - .89) / .11)); }
    }
    const placing = building < FLOORS && part >= .78;
    if (placing) floor(x, target, tw, fh, building, 0, time, alpha);
    line(hook, jib, hook, y, .6);
    ctx.fillStyle = `rgba(${GOLD},.95)`;
    ctx.fillRect(hook - 6, jib - 1, 12, 5);
    if (load) {
      const scale = part < .3 ? .42 : mix(.42, 1, ease((part - .3) / .3)), lw = tw * scale;
      const left = hook - lw / 2;
      line(hook, y - 9, left, y, .5); line(hook, y - 9, left + lw, y, .5);
      ctx.fillStyle = `rgba(${GOLD},${.3 * alpha})`;
      ctx.fillRect(left, y, lw, mix(8, fh, (scale - .42) / .58));
      ctx.strokeStyle = `rgba(${GOLD},${.95 * alpha})`;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(left, y, lw, mix(8, fh, (scale - .42) / .58));
    }
  }

  function dust(time) {
    for (let i = 0; i < 26; i++) {
      const speed = 6 + noise(i) * 12;
      const y = height - ((time * speed + noise(i + 30) * height) % height);
      const x = noise(i + 60) * width + Math.sin(time * .4 + i) * 14 + pointer.x * (6 + noise(i) * 14);
      ctx.fillStyle = `rgba(${LIGHT},${.08 + .2 * noise(i + 90)})`;
      ctx.beginPath(); ctx.arc(x, y, .7 + noise(i + 12) * 1.3, 0, 7); ctx.fill();
    }
  }

  function draw(time) {
    pointer.x += (pointer.tx - pointer.x) * .06;
    pointer.y += (pointer.ty - pointer.y) * .06;
    screen.style.setProperty("--px", pointer.x.toFixed(3));
    screen.style.setProperty("--py", pointer.y.toFixed(3));
    ctx.clearRect(0, 0, width, height);
    const ground = height - (wide ? 34 : 14);
    skyline(ground, time);
    line(0, ground, width, ground, .4);
    site(ground, time);
    dust(time);
  }
  function loop(now) {
    frame = 0;
    if (screen.hidden || document.hidden || still.matches) return;
    began = began || now;
    draw((now - began) / 1000);
    frame = requestAnimationFrame(loop);
  }
  function start() {
    if (screen.hidden) return;
    resize();
    if (still.matches) { draw(BUILD_TIME + 2); return; }
    if (!frame && !document.hidden) frame = requestAnimationFrame(loop);
  }

  addEventListener("resize", start);
  document.addEventListener("visibilitychange", start);
  still.addEventListener("change", start);
  new MutationObserver(start).observe(screen, { attributes: true, attributeFilter: ["hidden"] });
  screen.addEventListener("pointermove", (event) => {
    if (event.pointerType === "touch") return;
    pointer.tx = event.clientX / innerWidth * 2 - 1;
    pointer.ty = event.clientY / innerHeight * 2 - 1;
  });
  start();
})();
