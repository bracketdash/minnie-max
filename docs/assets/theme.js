/* The light / dark / system switch, on every page of the site. */

// The line in <head> has already set data-theme to light or dark. This adds the button at the top
// right of the page's header. Each tap moves on: light, dark, then system (follow the device), which is
// where everyone starts. A light or dark choice is saved; system clears it.
(() => {
  const KEY = "minniemax-theme";
  const root = document.documentElement;
  const device = matchMedia("(prefers-color-scheme: dark)");
  const meta = document.querySelector('meta[name="theme-color"]');
  const saved = () => {
    try {
      const t = localStorage.getItem(KEY);
      return t === "light" || t === "dark" ? t : "system";
    } catch (e) {
      return "system";
    }
  };

  // The icon shows the mode: a sun, a moon or a screen.
  const ICONS = {
    light:
      '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.2" fill="currentColor"/>' +
      '<path stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6"/></svg>',
    dark: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M20.5 14.6A8.5 8.5 0 0 1 9.4 3.5a8.5 8.5 0 1 0 11.1 11.1z"/></svg>',
    system:
      '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="12.5" rx="2" fill="none" stroke="currentColor" stroke-width="2"/>' +
      '<path stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M9 20.5h6M12 16.5v4"/></svg>',
  };
  const NEXT = { light: "dark", dark: "system", system: "light" };

  const button = document.createElement("button");
  button.type = "button";
  button.className = "theme-toggle";
  document.querySelector(".hero, .top").appendChild(button);

  let mode = saved();

  function show() {
    root.dataset.theme = mode === "system" ? (device.matches ? "dark" : "light") : mode;
    // The tooltip (and the name a screen reader reads) says the mode and what a tap does next.
    const label = `${mode[0].toUpperCase() + mode.slice(1)} mode — click for ${NEXT[mode]}`;
    button.innerHTML = ICONS[mode];
    button.setAttribute("aria-label", label);
    button.dataset.tip = label;
    if (meta) meta.content = getComputedStyle(root).getPropertyValue("--cream").trim(); // the phone's browser bar matches the header
  }

  button.addEventListener("click", () => {
    mode = NEXT[mode];
    try {
      if (mode === "system") localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, mode);
    } catch (e) {
      /* private mode: still switches this page */
    }
    show();
  });
  device.addEventListener("change", () => mode === "system" && show());
  window.addEventListener("storage", (e) => {
    if (e.key !== KEY) return;
    mode = saved();
    show();
  });

  show();
})();
