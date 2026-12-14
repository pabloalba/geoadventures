// TEMPORARY: a readout of the viewport sizes the browser reports, to diagnose the
// full-screen pages growing under Android's navigation bar. Remove once fixed.
(() => {
  const probe = document.createElement("div");
  probe.style.cssText =
    "position:fixed;left:0;top:0;width:0;visibility:hidden;pointer-events:none;" +
    "padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px);" +
    "padding-left:env(safe-area-max-inset-bottom,-1px);";
  const heights = {};
  for (const unit of ["dvh", "svh", "lvh", "vh"]) {
    heights[unit] = document.createElement("div");
    heights[unit].style.cssText = `position:fixed;left:0;top:0;width:0;visibility:hidden;height:100${unit}`;
  }

  const box = document.createElement("pre");
  box.style.cssText =
    "position:fixed;z-index:5000;top:calc(env(safe-area-inset-top,0px) + 4.5rem);left:50%;" +
    "transform:translateX(-50%);margin:0;padding:6px 8px;border-radius:6px;pointer-events:none;" +
    "font:11px/1.35 monospace;color:#fff;background:rgba(2,43,59,.85);white-space:pre";

  const navigation = performance.getEntriesByType("navigation")[0]?.type ?? "?";
  let shows = [];

  function update() {
    const style = getComputedStyle(probe);
    const px = (value) => Math.round(parseFloat(value) * 10) / 10;
    const main = document.querySelector("main").getBoundingClientRect();
    const standalone = matchMedia("(display-mode: standalone)").matches;
    box.textContent = [
      `inner ${innerWidth}×${innerHeight}  vv ${Math.round(visualViewport.height)}`,
      `client ${document.documentElement.clientHeight}  screen ${screen.height}  dpr ${devicePixelRatio}`,
      `dvh ${heights.dvh.offsetHeight} svh ${heights.svh.offsetHeight} lvh ${heights.lvh.offsetHeight} vh ${heights.vh.offsetHeight}`,
      `safe top ${px(style.paddingTop)} bottom ${px(style.paddingBottom)} max-bottom ${px(style.paddingLeft)}`,
      `html ${Math.round(document.documentElement.getBoundingClientRect().height)}  body ${Math.round(document.body.getBoundingClientRect().height)}  main bottom ${Math.round(main.bottom)}  scrollY ${scrollY}`,
      `${standalone ? "standalone" : "browser"}  nav ${navigation}  shows ${shows.join(",")}`,
    ].join("\n");
  }

  addEventListener("pageshow", (event) => {
    shows.push(event.persisted ? "bfcache" : "load");
    shows = shows.slice(-4);
    document.body.append(probe, ...Object.values(heights), box);
    update();
  });
  addEventListener("resize", update);
  visualViewport.addEventListener("resize", update);
  setInterval(update, 1000);
})();
