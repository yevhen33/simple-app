// Runs before the CSS loads so the page never flashes the wrong theme (see themeService.ts)
(function () {
  var theme = 'system';
  try {
    var stored = localStorage.getItem('theme');
    if (stored === 'light' || stored === 'dark') theme = stored;
  } catch (err) {
    // Storage can be blocked (privacy settings); following the OS is the right fallback
    theme = 'system';
  }
  document.documentElement.dataset.theme = theme;
})();
