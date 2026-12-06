try {
  var theme = localStorage.getItem("fanout-theme");
  var dark = theme === "dark" || (theme !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
} catch (error) {
  // The panel still renders in the light theme.
}
