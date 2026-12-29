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
    pond: ['#0a4f4c', '#0f3f3d'],
    ember: ['#7a3226', '#5a261e'],
    grove: ['#174f2c', '#143d24'],
    iris: ['#43358a', '#322a6c'],
    slate: ['#2f3c4e', '#232c3a'],
    honey: ['#6a450c', '#4a320c'],
    bloom: ['#7a3054', '#5a2440'],
  };
  var pair = colors[p] || colors.classic;
  var m = document.querySelector('meta[name="theme-color"]');
  if (m) m.setAttribute('content', dark ? pair[1] : pair[0]);
})();
