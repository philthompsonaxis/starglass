// Entering the code on a new device. It may load only the files in OPEN_FILES (server.js), so nothing is imported here.
const $ = (id) => document.getElementById(id);
const code = $('code');
const button = document.querySelector('#join button');
const say = (text) => { $('msg').textContent = text; };

// The server shows this page in place of a link whose code no longer works.
if (location.pathname.startsWith('/join/')) say('The code in that link does not work any more. Press Add a device on the gaming PC and use the new one.');

$('join').onsubmit = async (e) => {
  e.preventDefault();
  say('');
  if (!code.value.trim()) { say('Type the code shown on the gaming PC.'); return code.focus(); }
  button.disabled = true;
  try {
    const res = await fetch('/api/join', { method: 'POST', headers: { 'X-Kneeboard': '1' }, body: JSON.stringify({ code: code.value }) });
    if (res.ok) return location.reload(); // the server now answers with the page that was asked for
    say((await res.json()).error);
  } catch { say('Star Glass cannot be reached. Check that it is running on the gaming PC.'); }
  button.disabled = false;
  code.select();
};
