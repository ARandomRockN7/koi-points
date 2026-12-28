(function () {
  var t;
  try {
    t = localStorage.getItem('khoi:theme');
  } catch (e) {}
  var dark = t === 'dark' || (t !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  var m = document.querySelector('meta[name="theme-color"]');
  if (m) m.setAttribute('content', dark ? '#1b2f52' : '#14284b');
})();
