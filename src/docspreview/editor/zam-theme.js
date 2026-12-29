
// Added for Documents preview: the plugin asks for ?zamtheme=light|dark and the
// editor uses the matching "Modern" theme.
(function () {
  var theme = new URLSearchParams(location.search).get('zamtheme');
  if (theme !== 'light' && theme !== 'dark') return;
  try {
    localStorage.setItem('ran-theme', theme);
    localStorage.setItem('ui-theme-id', theme === 'dark' ? 'theme-night' : 'theme-white');
    localStorage.removeItem('ui-theme');
  } catch (e) {}
  document.documentElement.setAttribute('data-ran-theme', theme);
  document.documentElement.style.colorScheme = theme;
})();
