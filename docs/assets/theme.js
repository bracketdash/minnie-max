/* The light / dark switch, on every page of the site. */

// The line in <head> has already set data-theme. This adds the button at the top right of the
// page's header and keeps it in step with the device (until someone picks) and with other open tabs.
(() => {
  const KEY = "minniemax-theme";
  const root = document.documentElement;
  const device = matchMedia("(prefers-color-scheme: dark)");
  const meta = document.querySelector('meta[name="theme-color"]');
  const saved = () => {
    try {
      return localStorage.getItem(KEY);
    } catch (e) {
      return null;
    }
  };

  // A moon (go dark) or a sun (go light).
  const MOON =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M20.5 14.6A8.5 8.5 0 0 1 9.4 3.5a8.5 8.5 0 1 0 11.1 11.1z"/></svg>';
  const SUN =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.2" fill="currentColor"/>' +
    '<path stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6"/></svg>';

  const button = document.createElement("button");
  button.type = "button";
  button.className = "theme-toggle";
  document.querySelector(".hero, .top").appendChild(button);

  function set(theme) {
    root.dataset.theme = theme;
    const dark = theme === "dark";
    button.innerHTML = dark ? SUN : MOON;
    button.setAttribute("aria-label", dark ? "Switch to light mode" : "Switch to dark mode");
    button.title = button.getAttribute("aria-label");
    if (meta) meta.content = getComputedStyle(root).getPropertyValue("--cream").trim(); // the phone's browser bar matches the header
  }

  button.addEventListener("click", () => {
    const next = root.dataset.theme === "dark" ? "light" : "dark";
    try {
      localStorage.setItem(KEY, next);
    } catch (e) {
      /* private mode: still switches this page */
    }
    set(next);
  });
  device.addEventListener("change", () => {
    if (!saved()) set(device.matches ? "dark" : "light");
  });
  window.addEventListener("storage", (e) => {
    if (e.key === KEY) set(e.newValue || (device.matches ? "dark" : "light"));
  });

  set(root.dataset.theme === "dark" ? "dark" : "light");
})();
