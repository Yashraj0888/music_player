export type Theme = "light" | "dark";

const key = "np-theme";

// The layout resolves storage/system preference before first paint.
export function bootTheme(): Theme {
  const root = document.documentElement;
  const meta = document.querySelector('meta[name="theme-color"]');
  meta?.setAttribute(
    "content",
    getComputedStyle(root).getPropertyValue("--background").trim(),
  );
  return root.dataset.theme === "dark" ? "dark" : "light";
}

export function toggleTheme() {
  const root = document.documentElement;
  const theme = root.dataset.theme === "light" ? "dark" : "light";
  root.dataset.theme = theme;
  try {
    localStorage.setItem(key, theme);
  } catch {
    /* Keep the in-memory choice when site storage is disabled. */
  }
  return bootTheme();
}
