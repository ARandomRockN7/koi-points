(function () {
  var t;
  var p;
  try {
    t = localStorage.getItem('khoi:theme');
    p = localStorage.getItem('khoi:palette');
  } catch (e) {}
  var dark = t === 'dark' || (t !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  var palettes = {
    pond: 1,
    ember: 1,
    grove: 1,
    iris: 1,
    slate: 1,
    honey: 1,
    bloom: 1,
  };
  if (p && palettes[p]) document.documentElement.dataset.palette = p;
  var colors = {
    classic: ['#14284b', '#1b2f52'],
    pond: ['#0f6e6a', '#134e4b'],
    ember: ['#9a3f2f', '#6e2e24'],
    grove: ['#1f6b3a', '#1a4d2c'],
    iris: ['#5b4bb0', '#3d3480'],
    slate: ['#3d4c63', '#2a3548'],
    honey: ['#8a5a12', '#5c3d0e'],
    bloom: ['#9a3d68', '#6d2c4a'],
  };
  var pair = colors[p] || colors.classic;
  var m = document.querySelector('meta[name="theme-color"]');
  if (m) m.setAttribute('content', dark ? pair[1] : pair[0]);
})();
