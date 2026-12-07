/*
  Progressive enhancement for every page. The site works without this file:
  all content is visible, and the email links work.

  1. Scroll reveal for cards, jobs and project blocks
  2. "Copy email" buttons (shown only when the Clipboard API exists)
  3. Hero canvas: a CT slice is scanned, and swept pixels flow through a small
     network into five outputs (BrainCT's five hemorrhage subtypes)

  Under prefers-reduced-motion nothing moves: items show at once and the canvas
  draws a single still frame.
*/
(function () {
  "use strict";

  var root = document.documentElement;
  root.classList.add("js");
  var still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- 1. Scroll reveal ---------- */

  var items = document.querySelectorAll(".section-head, .featured-grid > *, .job, .card");
  Array.prototype.forEach.call(items, function (el) { el.classList.add("reveal"); });

  if (still || !("IntersectionObserver" in window)) {
    Array.prototype.forEach.call(items, function (el) { el.classList.add("in"); });
  } else {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add("in");
          io.unobserve(entry.target);
        }
      });
    }, { rootMargin: "0px 0px -8% 0px" });

    Array.prototype.forEach.call(items, function (el, i) {
      el.style.transitionDelay = (i % 2) * 90 + "ms";
      io.observe(el);
    });
  }

  /* ---------- 2. Copy email ---------- */

  Array.prototype.forEach.call(document.querySelectorAll("[data-copy]"), function (button) {
    if (!navigator.clipboard) return;
    button.hidden = false;
    var status = document.getElementById(button.getAttribute("aria-describedby"));
    button.addEventListener("click", function () {
      navigator.clipboard.writeText(button.getAttribute("data-copy")).then(
        function () { if (status) status.textContent = "Email copied to clipboard."; },
        function () { if (status) status.textContent = "Couldn't copy. Use the email link instead."; }
      );
    });
  });

  /* ---------- 2b. Project filters (projects page) ---------- */

  var filterBar = document.querySelector("[data-filters]");
  if (filterBar) {
    var cards = document.querySelectorAll("[data-areas]");
    var groups = document.querySelectorAll(".project-group");
    var buttons = filterBar.querySelectorAll("[data-filter]");
    var statusEl = document.getElementById("filter-status");
    filterBar.hidden = false;

    var apply = function (area) {
      var shown = 0;
      Array.prototype.forEach.call(cards, function (card) {
        var match = area === "all" || card.getAttribute("data-areas").split(" ").indexOf(area) !== -1;
        card.hidden = !match;
        if (match) {
          shown++;
          card.classList.add("in"); // never leave a filtered-in card mid-reveal
        }
      });
      Array.prototype.forEach.call(groups, function (group) {
        group.hidden = !group.querySelector("[data-areas]:not([hidden])");
      });
      Array.prototype.forEach.call(buttons, function (b) {
        b.setAttribute("aria-pressed", String(b.getAttribute("data-filter") === area));
      });
      if (statusEl) {
        statusEl.textContent = area === "all"
          ? "Showing all " + cards.length + " projects."
          : "Showing " + shown + " of " + cards.length + " projects.";
      }
    };

    Array.prototype.forEach.call(buttons, function (b) {
      b.addEventListener("click", function () { apply(b.getAttribute("data-filter")); });
    });
    apply("all");
  }

  /* ---------- 3. Hero canvas ---------- */

  var canvas = document.getElementById("hero-canvas");
  if (!canvas || !canvas.getContext) return;
  var ctx = canvas.getContext("2d");

  var css = getComputedStyle(root);
  var C = {
    blue: css.getPropertyValue("--blue-300").trim() || "#8ab8ff",
    deep: css.getPropertyValue("--blue-500").trim() || "#3d82ff",
    line: css.getPropertyValue("--line").trim() || "#1c2d50",
    accent: css.getPropertyValue("--accent").trim() || "#ffb340"
  };

  var W = 0, H = 0, dots = [], layers = [], particles = [];
  var angle = -Math.PI / 2, frame = 0, raf = 0, running = false;

  function rgba(hex, a) {
    var h = hex.replace("#", "");
    var n = parseInt(h.length === 3 ? h.replace(/./g, "$&$&") : h, 16);
    return "rgba(" + (n >> 16 & 255) + "," + (n >> 8 & 255) + "," + (n & 255) + "," + a + ")";
  }

  function layout() {
    var rect = canvas.getBoundingClientRect();
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = rect.width; H = rect.height;
    if (!W || !H) return;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // CT slice: dots inside an ellipse, brighter near the skull edge
    var cx = W * 0.27, cy = H * 0.5, rx = W * 0.19, ry = H * 0.36;
    var step = Math.max(7, Math.round(W / 64));
    dots = [];
    for (var y = cy - ry; y <= cy + ry; y += step) {
      for (var x = cx - rx; x <= cx + rx; x += step) {
        var d = Math.pow((x - cx) / rx, 2) + Math.pow((y - cy) / ry, 2);
        if (d > 1) continue;
        dots.push({
          x: x, y: y,
          a: Math.atan2(y - cy, x - cx),
          base: d > 0.78 ? 0.55 : 0.12 + Math.random() * 0.12,
          glow: 0
        });
      }
    }
    layers = [
      column(W * 0.58, 5, H),
      column(W * 0.72, 4, H),
      column(W * 0.87, 5, H) // five subtype outputs
    ];
    layout.center = { x: cx, y: cy, r: Math.max(rx, ry) };
  }

  function column(x, n, h) {
    var nodes = [], gap = h / (n + 1);
    for (var i = 1; i <= n; i++) nodes.push({ x: x, y: gap * i, flash: 0, hot: false });
    return nodes;
  }

  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

  function spawn() {
    var lit = dots.filter(function (d) { return d.glow > 0.6; });
    if (!lit.length) return;
    var from = pick(lit);
    particles.push({
      path: [from, pick(layers[0]), pick(layers[1]), pick(layers[2])],
      seg: 0, t: 0, speed: 0.018 + Math.random() * 0.012,
      hot: Math.random() < 0.18 // a few "positive" findings get the accent
    });
  }

  function drawStatic() {
    ctx.clearRect(0, 0, W, H);

    // connections between layers
    ctx.lineWidth = 1;
    ctx.strokeStyle = rgba(C.deep, 0.14);
    for (var l = 0; l < layers.length - 1; l++) {
      layers[l].forEach(function (a) {
        layers[l + 1].forEach(function (b) {
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        });
      });
    }

    // slice dots
    dots.forEach(function (d) {
      var a = Math.min(1, d.base + d.glow * 0.85);
      ctx.fillStyle = rgba(C.blue, a);
      ctx.fillRect(d.x - 1.2, d.y - 1.2, 2.4, 2.4);
    });

    // scan line
    var c = layout.center;
    var grad = ctx.createLinearGradient(c.x, c.y, c.x + Math.cos(angle) * c.r, c.y + Math.sin(angle) * c.r);
    grad.addColorStop(0, rgba(C.blue, 0));
    grad.addColorStop(1, rgba(C.blue, 0.7));
    ctx.strokeStyle = grad;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(c.x, c.y);
    ctx.lineTo(c.x + Math.cos(angle) * c.r * 1.08, c.y + Math.sin(angle) * c.r * 1.08);
    ctx.stroke();

    // nodes
    layers.forEach(function (layer, li) {
      layer.forEach(function (n) {
        var r = li === 2 ? 6 : 4.5;
        ctx.beginPath();
        ctx.arc(n.x, n.y, r, 0, Math.PI * 2);
        ctx.fillStyle = "#0d1830";
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = n.flash > 0.05
          ? rgba(n.hot ? C.accent : C.blue, 0.35 + n.flash * 0.65)
          : rgba(C.deep, 0.55);
        ctx.stroke();
        if (n.flash > 0.05) {
          ctx.beginPath();
          ctx.arc(n.x, n.y, r + 6 * n.flash, 0, Math.PI * 2);
          ctx.strokeStyle = rgba(n.hot ? C.accent : C.blue, n.flash * 0.35);
          ctx.stroke();
        }
      });
    });

    // particles
    particles.forEach(function (p) {
      var a = p.path[p.seg], b = p.path[p.seg + 1];
      var x = a.x + (b.x - a.x) * p.t, y = a.y + (b.y - a.y) * p.t;
      var color = p.hot && p.seg === 2 ? C.accent : C.blue;
      ctx.beginPath();
      ctx.arc(x, y, 2.2, 0, Math.PI * 2);
      ctx.fillStyle = rgba(color, 0.95);
      ctx.fill();
    });
  }

  function tick() {
    frame++;
    angle += 0.014;

    dots.forEach(function (d) {
      var diff = Math.abs(Math.atan2(Math.sin(d.a - angle), Math.cos(d.a - angle)));
      if (diff < 0.06) d.glow = 1;
      d.glow *= 0.955;
    });

    if (frame % 7 === 0) spawn();

    for (var i = particles.length - 1; i >= 0; i--) {
      var p = particles[i];
      p.t += p.speed;
      if (p.t >= 1) {
        p.t = 0; p.seg++;
        var node = p.path[p.seg];
        if (node && node.flash !== undefined) {
          node.flash = 1;
          node.hot = p.hot && p.seg === 3;
        }
        if (p.seg >= p.path.length - 1) particles.splice(i, 1);
      }
    }

    layers.forEach(function (layer) {
      layer.forEach(function (n) { n.flash *= 0.93; });
    });

    drawStatic();
    if (running) raf = requestAnimationFrame(tick);
  }

  function start() {
    if (running || still) return;
    running = true;
    raf = requestAnimationFrame(tick);
  }

  function stop() {
    running = false;
    cancelAnimationFrame(raf);
  }

  layout();

  if (still) {
    // One still frame: a quarter of the slice lit, a few nodes marked
    dots.forEach(function (d) {
      var diff = Math.atan2(Math.sin(d.a - angle), Math.cos(d.a - angle));
      if (diff < 0 && diff > -1.2) d.glow = 1 + diff / 1.2;
    });
    layers[2][1].flash = 1; layers[2][1].hot = true;
    layers[2][3].flash = 0.7;
    drawStatic();
  } else {
    var visible = true;
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (entries) {
        visible = entries[0].isIntersecting;
        if (visible && !document.hidden) start(); else stop();
      }).observe(canvas);
    } else {
      start();
    }
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) stop(); else if (visible) start();
    });
  }

  var resizeTimer;
  window.addEventListener("resize", function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      layout(); particles = [];
      if (!running) drawStatic();
    }, 150);
  });
})();
