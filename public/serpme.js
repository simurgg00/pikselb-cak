(function () {
  // oyundaki İngilizce yazıları ekranda Türkçe göster
  ['fillText', 'strokeText'].forEach(function (f) {
    var old = CanvasRenderingContext2D.prototype[f];
    CanvasRenderingContext2D.prototype[f] = function (s) {
      arguments[0] = String(s).replace('WHO IS THIS?', 'BU KİM?').replace('Thank you!', 'Teşekkürler!');
      return old.apply(this, arguments);
    };
  });

  var c = document.createElement('canvas');
  c.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:100vh;height:100dvh;pointer-events:none;z-index:4';
  document.body.appendChild(c);
  var g = c.getContext('2d'), p = [], t = 0, last = 0;
  var colors = ['#fff', '#fff3b0', '#ffd34a', '#ff8fab'];

  function frame(now) {
    requestAnimationFrame(frame);
    var dt = Math.min(0.05, (now - last) / 1000 || 0); last = now;
    var W = innerWidth, H = innerHeight;
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    g.clearRect(0, 0, W, H);
    var mode = window.__game && window.__game.state().mode;
    if (mode !== 'hold') { t = 0; p = []; return; }
    t += dt;

    // oyundaki tahtanın yeri
    var B = Math.min(W * 0.78, H * 0.40), bx = W / 2 - B / 2, by = H * 0.52 - B / 2;

    if (t < 1.4) {
      var x = bx + B * (0.1 + 0.8 * t / 1.4);
      var y = by - B * 0.04 + Math.sin(t * 30) * B * 0.025;
      for (var i = 0; i < 4; i++) p.push({
        x: x - B * 0.06 + Math.random() * B * 0.05, y: y + B * 0.07,
        vx: (Math.random() - 0.5) * B * 0.25, vy: Math.random() * B * 0.2,
        end: by + B * (0.1 + Math.random() * 0.88),
        col: colors[Math.floor(Math.random() * colors.length)]
      });
      // baharatlık
      var w = B * 0.11, h = B * 0.17;
      g.save(); g.translate(x, y); g.rotate(-2.4 + Math.sin(t * 30) * 0.15);
      g.fillStyle = '#fff6e6'; g.fillRect(-w / 2, -h / 2, w, h);
      g.fillStyle = '#d62828'; g.fillRect(-w / 2, -h * 0.18, w, h * 0.4);
      g.fillStyle = '#b8c2cc'; g.fillRect(-w * 0.55, -h / 2 - h * 0.18, w * 1.1, h * 0.2);
      g.fillStyle = '#fff'; g.font = (w * 0.6) + 'px Arial';
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('★', 0, h * 0.03);
      g.restore();
    }

    var s = Math.max(2, B * 0.011);
    p.forEach(function (q) {
      if (q.y < q.end) { q.vy += B * 2.2 * dt; q.x += q.vx * dt; q.y = Math.min(q.end, q.y + q.vy * dt); }
      g.fillStyle = q.col; g.fillRect(q.x, q.y, s, s);
    });
  }
  requestAnimationFrame(frame);
})();
