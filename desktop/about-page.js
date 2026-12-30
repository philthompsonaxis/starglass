const $ = (id) => document.getElementById(id);
window.app.about().then((a) => {
  for (const id of ['version', 'folder', 'contact', 'license', 'donations', 'unofficial']) $(id).textContent = a[id];
  for (const id of ['does', 'limits', 'data']) $(id).append(...a[id].map((text) => Object.assign(document.createElement('li'), { textContent: text })));
  $('accept').hidden = !a.first;
  if (a.first) { $('close').textContent = 'Quit'; $('accept').focus(); }
});
$('accept').onclick = () => window.app.accept();
$('donate').onclick = () => window.app.donate();
$('close').onclick = () => window.close();
