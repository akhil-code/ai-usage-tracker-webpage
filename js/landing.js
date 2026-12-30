// Landing page: the two popup demos, and blocks that play once as they scroll into view.
(function () {
  "use strict";

  var NAME = "[App name]";
  var EASE = "cubic-bezier(0.2, 0.8, 0.2, 1)";

  // Both demos replace a still version that is already in the page.
  function startDemos() {
    var popup = document.getElementById("demo-popup");
    var setup = document.getElementById("demo-connect");

    var demo = Meters.overview(popup, {
      name: NAME,
      usage: Meters.sample(),
      headingTag: "p",
      onRefresh: function () { return Meters.sample(); }
    });
    document.getElementById("demo-hint").hidden = false;
    tourWhenSeen(popup, demo);

    var ids = ["claude"];
    Meters.connect(setup, {
      tools: [connected("claude"), { id: "chatgpt", state: "signedOut" }, { id: "gemini", state: "idle" }],
      headingTag: "h3",
      onConnect: function (id) { ids.push(id); return connected(id); },
      onDone: function () { showLimits(setup, ids); }
    });
  }

  function connected(id) {
    var usage = Meters.sample().find(function (tool) { return tool.id === id; });
    return { id: id, state: "done", plan: usage.plan, left: Meters.tightest(usage.limits).left };
  }

  // "Show my limits" turns the setup popup into the limits popup, with the tools connected so far.
  function showLimits(root, ids) {
    function usage() {
      return Meters.sample().filter(function (tool) { return ids.includes(tool.id); });
    }
    Meters.overview(root, { name: NAME, usage: usage(), headingTag: "p", onRefresh: usage });
    root.querySelector(".mt-title").focus({ preventScroll: true });
  }

  // Opens each tool once, starting when the popup is on screen. If someone gets to the popup first, it never starts.
  function tourWhenSeen(root, demo) {
    var order = ["chatgpt", "gemini", "claude"];
    if (typeof IntersectionObserver !== "function") return demo.tour(order);
    var watcher = new IntersectionObserver(function (entries) {
      if (!entries.some(function (entry) { return entry.isIntersecting; })) return;
      watcher.disconnect();
      demo.tour(order);
    }, { threshold: 0.5 });
    function cancel() { watcher.disconnect(); }
    root.addEventListener("pointerenter", cancel, { once: true });
    root.addEventListener("focusin", cancel, { once: true });
    watcher.observe(root);
  }

  // Everything is already in its finished look; these only play over it.
  function startReveals() {
    if (typeof IntersectionObserver !== "function") return;
    var calm = matchMedia("(prefers-reduced-motion: reduce)");
    if (calm.matches) return;
    var running = [];

    function animate(element, frames, duration, delay) {
      running.push(element.animate(frames, { duration: duration, delay: delay, easing: EASE, fill: "backwards" }));
    }

    function play(element) {
      if (element.hasAttribute("data-bars")) {
        element.querySelectorAll(".lit").forEach(function (bar, i) {
          animate(bar, [
            { opacity: 0.2, transform: "scaleY(0.3)" },
            { opacity: 1, transform: "scaleY(1.1)", offset: 0.6 },
            { opacity: 1, transform: "none" }
          ], 480, 260 + i * 34);
        });
      } else {
        animate(element, [
          { opacity: 0, transform: "translateY(34px)" },
          { opacity: 1, transform: "none" }
        ], 700, Number(element.dataset.rise) * 110);
      }
    }

    var watcher = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        watcher.unobserve(entry.target);
        play(entry.target);
      });
    });
    document.querySelectorAll("[data-rise], [data-bars]").forEach(function (element) { watcher.observe(element); });

    calm.addEventListener("change", function () {
      if (!calm.matches) return;
      watcher.disconnect();
      running.forEach(function (animation) { animation.cancel(); });
    });
  }

  startReveals();
  if (window.Meters) startDemos();
})();
