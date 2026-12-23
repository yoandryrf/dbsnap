// Applies the saved theme before the first paint, so the page does not flash.
try {
  const saved = localStorage.getItem("dbsnap.theme");
  if (saved === "light" || saved === "dark") document.documentElement.dataset.theme = saved;
} catch { /* storage blocked */ }
