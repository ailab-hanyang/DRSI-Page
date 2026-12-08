// Scene-aware Candidate Retrieval (GRC + DRC) on the real DRSI vocabulary.
// The arithmetic follows DRSITrajHead.dynamic_reachability_pruning of the released code in float32.
(function (root) {
  "use strict";
  var f = Math.fround;
  var CMD_BIT = { left: 1, straight: 2, right: 4 };

  function decode(b64, Ctor) {
    var bin = typeof atob === "function" ? atob(b64) : Buffer.from(b64, "base64").toString("binary");
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Ctor(bytes.buffer);
  }

  function load(raw) {
    return {
      n: raw.n,
      k: raw.steps.length,                 // poses kept per trajectory
      pts: decode(raw.pts, Float32Array),  // (n, k, 2): x forward, y left [m]
      mask: decode(raw.mask, Uint8Array)   // bit 0 left, bit 1 straight, bit 2 right
    };
  }

  function norm(dx, dy) {
    return f(Math.sqrt(f(f(dx * dx) + f(dy * dy))));
  }

  // Global Route Compliance: lookup of the precomputed maneuver cluster.
  function grc(vocab, cmd) {
    var bit = CMD_BIT[cmd], out = [];
    for (var i = 0; i < vocab.n; i++) if (vocab.mask[i] & bit) out.push(i);
    return out;
  }

  // Dynamic Reachability Compliance: soft kinematic score, thresholded at 0.5.
  function drcScore(vocab, i, vx, vy) {
    var p = vocab.pts, o = i * vocab.k * 2;
    var x1 = p[o], y1 = p[o + 1], x2 = p[o + 2], y2 = p[o + 3], x3 = p[o + 4], y3 = p[o + 5];
    var a = norm(f(x2 - x1), f(y2 - y1));
    var b = norm(f(x3 - x2), f(y3 - y2));
    var c = norm(f(x3 - x1), f(y3 - y1));
    var s = f(f(f(a + b) + c) / 2);
    var area = f(Math.sqrt(f(f(f(s * f(s - a)) * f(s - b)) * f(s - c))));
    var kappa = f(f(4 * area) / f(f(f(a * b) * c) + f(1e-6)));
    var ax = f(f(x3 - f(vx)) / 0.5);
    var ay = f(f(f(y3 - f(vy)) / 0.5) + f(kappa * f(f(x3 * x3) + f(y3 * y3))));
    var sPos = f(f(-0.5 * f(Math.tanh(f(ax - 3)))) + 0.5);
    var sNeg = f(f(0.5 * f(Math.tanh(f(0.5 * f(ax + 5))))) + 0.5);
    var sY = f(f(-0.5 * f(Math.tanh(f(f(0.5 * Math.abs(ay)) - 3)))) + 0.5);
    return f(f(f(sPos * sNeg) + sY) / 2);
  }

  function drc(vocab, grcIdx, vx, vy) {
    var out = [];
    for (var j = 0; j < grcIdx.length; j++) {
      if (drcScore(vocab, grcIdx[j], vx, vy) > 0.5) out.push(grcIdx[j]);
    }
    return out.length ? out : grcIdx.slice();  // fall back to the GRC set
  }

  var api = { load: load, grc: grc, drc: drc };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.DRSI_SCR = api;
})(typeof window !== "undefined" ? window : this);
