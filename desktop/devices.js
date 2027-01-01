// The tray's "Add a device": firewall first, then home network access, then the code.
import { isAllowed } from './firewall.js';

/**
 * call(path, body)  asks the running server; without a body it only reads
 * ask(question)     shows a question and gives true for its first button
 * tell(message)     shows a message
 */
export async function addDevice({ call, ask, tell, check, allow }) {
  const before = await call('/api/network');
  const { port } = before;
  if (!before.on && !await ask({
    title: 'Let devices on your home network use Star Glass?', yes: 'Turn on',
    detail: 'Each device needs a code first. The connection is not encrypted, so use this only on a home network you trust. You can turn it off on the Phones and tablets page.',
  })) return false;

  const found = await check(port);
  if (found && !isAllowed(found, port)) {
    const blocks = found.blocked.length ? `\n\nThese rules block Star Glass and will be turned off:\n${found.blocked.map((n) => `- ${n}`).join('\n')}` : '';
    const yes = await ask({
      title: 'Allow devices through Windows Firewall?', yes: 'Allow devices', no: 'Skip',
      detail: `This opens only port ${port}, only on private networks, only for devices on the same network. Windows will ask for permission.${blocks}`,
    });
    if (yes && !await allow(port, found.blocked.length > 0)) await tell({ title: 'Windows Firewall was not changed.', detail: 'Devices may not be able to connect. Press Add a device to try again.' });
  }

  const now = await call(before.on ? '/api/network/add' : '/api/network', before.on ? {} : { on: true });
  const home = now.addresses[0];
  if (!home) { await tell({ title: 'This PC is not on a home network.', detail: 'Connect it to your router, then press Add a device again.' }); return false; }
  const { code } = now.adding;
  const open = await ask({
    title: `Code: ${code.slice(0, 4)}-${code.slice(4)}`, yes: 'Open Star Glass', no: 'Close',
    detail: `On the device, open http://${home.address}:${now.port} and type the code. It works for 10 minutes.\n\nTo scan a picture instead, open Phones and tablets in Star Glass.${home.public ? `\n\nWindows treats "${home.name}" as a public network, so it blocks your devices. If it is your home network, change it to Private in Windows Settings.` : ''}`,
  });
  return open;
}
