// confetti(): a burst of paper bits in the app's colours, thrown up from the bottom of the
// screen, that fall and drift on a canvas above everything: a popover, so it is drawn above
// an open modal dialog too. Nothing with reduced motion.
function confetti() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const colours = ["#f1602a", "#fd8c44", "#e4ef8f", "#034e49", "#ffffff"];
  const canvas = document.createElement("canvas");
  canvas.className = "confetti";
  canvas.setAttribute("aria-hidden", "true");
  canvas.popover = "manual";
  document.body.append(canvas);
  canvas.showPopover?.();
  const context = canvas.getContext("2d");
  const ratio = window.devicePixelRatio || 1;
  const width = innerWidth;
  const height = innerHeight;
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  context.scale(ratio, ratio);

  const pieces = Array.from({ length: 140 }, (_, index) => {
    // From both lower corners, towards the middle and up.
    const side = index % 2 ? 1 : -1;
    const angle = (Math.PI / 2) * (1 + side * (0.15 + Math.random() * 0.45));
    const speed = height * (0.024 + Math.random() * 0.022);
    return {
      x: side < 0 ? width * 0.05 : width * 0.95,
      y: height,
      vx: Math.cos(angle) * speed,
      vy: -Math.sin(angle) * speed,
      size: 6 + Math.random() * 6,
      spin: Math.random() * Math.PI,
      spinSpeed: (Math.random() - 0.5) * 0.3,
      colour: colours[index % colours.length],
    };
  });

  // Air drag slows them down fast, so they float down after the burst. Steps are measured
  // in 60 Hz frames, to fall at the same speed on 120 Hz screens.
  const start = performance.now();
  let last = start;
  function frame(now) {
    const step = Math.min((now - last) / (1000 / 60), 3);
    const drag = 0.96 ** step;
    last = now;
    context.clearRect(0, 0, width, height);
    let visible = false;
    for (const piece of pieces) {
      piece.vy = (piece.vy + height * 0.00018 * step) * drag;
      piece.vx *= drag;
      piece.spin += piece.spinSpeed * step;
      piece.x += (piece.vx + Math.sin(piece.spin)) * step;
      piece.y += piece.vy * step;
      if (piece.y > height + 20) continue;
      visible = true;
      // Turning over: the bit narrows and widens as it spins.
      context.save();
      context.translate(piece.x, piece.y);
      context.rotate(piece.spin);
      context.scale(1, Math.cos(piece.spin * 2));
      context.fillStyle = piece.colour;
      context.fillRect(-piece.size / 2, -piece.size / 4, piece.size, piece.size / 2);
      context.restore();
    }
    if (visible && now - start < 7000) requestAnimationFrame(frame);
    else canvas.remove();
  }
  requestAnimationFrame(frame);
}
