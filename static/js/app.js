(function () {
  "use strict";

  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  function css(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }
  function fmt(n) { return n.toLocaleString("en-US"); }

  // ---------------------------------------------------------------- retrieval demo
  (function demo() {
    var canvas = document.getElementById("scr-canvas");
    if (!canvas || !window.DRSI_VOCAB || !window.DRSI_SCR) return;
    var SCR = window.DRSI_SCR, vocab = SCR.load(window.DRSI_VOCAB);
    var ctx = canvas.getContext("2d");
    var W = canvas.width, H = canvas.height;

    // world frame: x forward, y left [m]  ->  screen: forward is up
    var FWD = 62, LAT = 30, MARGIN = 26;
    var scale = Math.min((H - 2 * MARGIN) / (FWD + 4), (W - 2 * MARGIN) / (2 * LAT));
    var ox = W / 2, oy = H - MARGIN - 4 * scale;
    function sx(y) { return ox - y * scale; }
    function sy(x) { return oy - x * scale; }

    var state = { cmd: "right", speed: 1.4, step: 0, playing: !reduceMotion };
    var all = [], grc = [], drc = [];
    for (var i = 0; i < vocab.n; i++) all.push(i);

    var layers = [0, 1, 2].map(function () {
      var c = document.createElement("canvas"); c.width = W; c.height = H; return c;
    });
    var alpha = [1, 0, 0], target = [1, 0, 0];

    function drawSet(layer, idx, color, a, width) {
      var c = layers[layer].getContext("2d");
      c.clearRect(0, 0, W, H);
      c.strokeStyle = color; c.globalAlpha = a; c.lineWidth = width; c.lineJoin = "round";
      var p = vocab.pts, k = vocab.k, CHUNK = 96;
      for (var s = 0; s < idx.length; s += CHUNK) {       // chunked so that overlapping strokes build up density
        c.beginPath();
        for (var j = s; j < Math.min(s + CHUNK, idx.length); j++) {
          var o = idx[j] * k * 2;
          c.moveTo(sx(0), sy(0));
          for (var t = 0; t < k; t++) c.lineTo(sx(p[o + 2 * t + 1]), sy(p[o + 2 * t]));
        }
        c.stroke();
      }
    }

    function drawFrame() {
      ctx.clearRect(0, 0, W, H);
      var ink = css("--muted"), line = css("--line");
      // range rings every 10 m
      ctx.lineWidth = 1; ctx.strokeStyle = line; ctx.fillStyle = ink; ctx.font = "18px sans-serif"; ctx.textAlign = "left";
      for (var r = 10; r <= 60; r += 10) {
        ctx.beginPath(); ctx.arc(ox, oy, r * scale, Math.PI, 2 * Math.PI); ctx.stroke();
        ctx.fillText(r + " m", ox + r * scale * 0.643 + 6, oy - r * scale * 0.766 - 2);  // along a ray 40 deg right of forward
      }
      for (var l = 0; l < 3; l++) {
        if (alpha[l] <= 0.002) continue;
        ctx.globalAlpha = alpha[l]; ctx.drawImage(layers[l], 0, 0);
      }
      ctx.globalAlpha = 1;
      // ego vehicle
      var ew = 2.3 * scale, el = 5.2 * scale;
      ctx.fillStyle = css("--ink"); ctx.fillRect(ox - ew / 2, oy - el * 0.28, ew, el);
    }

    function restyle() {
      drawSet(0, all, css("--vocab"), 0.17, 1.3);
      drawSet(1, grc, css("--grc"), 0.26, 1.3);
      drawSet(2, drc, css("--drc"), 0.36, 1.4);
    }

    var raf = 0;
    function animate() {
      var moving = false;
      for (var l = 0; l < 3; l++) {
        var d = target[l] - alpha[l];
        if (Math.abs(d) > 0.004) { alpha[l] += reduceMotion ? d : d * 0.14; moving = true; } else alpha[l] = target[l];
      }
      drawFrame();
      raf = moving ? requestAnimationFrame(animate) : 0;
    }
    function kick() { if (!raf) raf = requestAnimationFrame(animate); }

    var LABELS = ["Full vocabulary", "After Global Route Compliance", "After Dynamic Reachability Compliance"];
    function showStep(step) {
      state.step = step;
      // earlier stages stay faintly visible behind the current one
      target = step === 0 ? [1, 0, 0] : step === 1 ? [0.22, 1, 0] : [0.12, 0.2, 1];
      document.getElementById("stage-label").textContent = LABELS[step];
      Array.prototype.forEach.call(document.querySelectorAll("#steps li"), function (li) {
        li.classList.toggle("on", +li.dataset.step === step);
      });
      kick();
    }

    function recompute(redrawGrc) {
      if (redrawGrc) { grc = SCR.grc(vocab, state.cmd); drawSet(1, grc, css("--grc"), 0.26, 1.3); }
      drc = SCR.drc(vocab, grc, state.speed, 0);
      drawSet(2, drc, css("--drc"), 0.36, 1.4);
      document.getElementById("n-grc").textContent = fmt(grc.length);
      document.getElementById("n-drc").textContent = fmt(drc.length);
      document.getElementById("meter-grc").style.width = (100 * grc.length / vocab.n) + "%";
      document.getElementById("meter-drc").style.width = (100 * drc.length / vocab.n) + "%";
      document.getElementById("readout-text").innerHTML =
        "The evaluator reranks <b>" + fmt(drc.length) + "</b> of " + fmt(vocab.n) + " candidates (" +
        (100 * drc.length / vocab.n).toFixed(1) + "%).";
      kick();
    }

    // controls
    Array.prototype.forEach.call(document.querySelectorAll(".seg button"), function (b) {
      b.addEventListener("click", function () {
        state.cmd = b.dataset.cmd;
        Array.prototype.forEach.call(document.querySelectorAll(".seg button"), function (o) { o.classList.toggle("on", o === b); });
        recompute(true);
        if (state.step === 0) showStep(1);
      });
    });
    var slider = document.getElementById("speed"), pending = false;
    slider.addEventListener("input", function () {
      state.speed = parseFloat(slider.value);
      document.getElementById("speed-out").textContent = state.speed.toFixed(1) + " m/s";
      if (pending) return;
      pending = true;
      requestAnimationFrame(function () { pending = false; recompute(false); if (state.step !== 2) showStep(2); });
      setPlaying(false);
    });
    Array.prototype.forEach.call(document.querySelectorAll("#steps li"), function (li) {
      li.querySelector("button").addEventListener("click", function () { setPlaying(false); showStep(+li.dataset.step); });
    });

    var timer = 0, playBtn = document.getElementById("play");
    function setPlaying(on) {
      state.playing = on;
      playBtn.textContent = on ? "Pause" : "Play";
      clearInterval(timer);
      if (on) timer = setInterval(function () { showStep((state.step + 1) % 3); }, 2400);
    }
    playBtn.addEventListener("click", function () { setPlaying(!state.playing); });

    window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", function () { restyle(); kick(); });

    restyle();
    recompute(true);
    showStep(0);
    setPlaying(state.playing);
  })();

  // ---------------------------------------------------------------- latency bars
  (function bars() {
    var box = document.getElementById("bars");
    if (!box) return;
    var rows = box.querySelectorAll(".bar"), max = 163.4;
    function fill() {
      Array.prototype.forEach.call(rows, function (r) { r.querySelector("i").style.width = (100 * r.dataset.ms / max) + "%"; });
    }
    if (!("IntersectionObserver" in window)) return fill();
    var io = new IntersectionObserver(function (e) { if (e[0].isIntersecting) { fill(); io.disconnect(); } }, { threshold: 0.3 });
    io.observe(box);
  })();

  // ---------------------------------------------------------------- bibtex
  (function bib() {
    var btn = document.getElementById("copy-bib");
    if (!btn || !navigator.clipboard) return;
    btn.addEventListener("click", function () {
      navigator.clipboard.writeText(document.getElementById("bib-text").textContent).then(function () {
        btn.textContent = "Copied"; setTimeout(function () { btn.textContent = "Copy"; }, 1500);
      });
    });
  })();
})();
