// Builds the Windows installer into dist/. Run it with: npm run dist
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, Arch, Platform } from 'electron-builder';
import { contactMissing, installText, loadAbout } from './about.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const about = loadAbout();
if (contactMissing(about)) console.warn('\nWARNING: no support and privacy contact yet. Set "contact" in desktop/about.json before a public release.\n');

fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
fs.writeFileSync(path.join(root, 'dist', 'before-you-install.txt'), installText(about)); // installer.nsh shows it
process.env.CSC_IDENTITY_AUTO_DISCOVERY = 'false'; // unsigned for now

const made = await build({
  projectDir: root,
  targets: Platform.WINDOWS.createTarget('nsis', Arch.x64),
  publish: 'never',
  config: {
    appId: 'StarGlass.Desktop',
    productName: 'Star Glass',
    copyright: 'Unofficial. Not endorsed by Cloud Imperium Games.',
    directories: { output: 'dist', buildResources: 'desktop' },
    files: [
      'package.json', 'src/**', 'public/**', 'proto/**', 'licenses/**', 'LICENSE', 'LICENSE-EXCEPTION.md', 'tools/allow-devices.ps1',
      'desktop/**', '!desktop/build.js', '!desktop/installer.nsh',
      '!public/art', '!public/voice', // the user's own files, when built from a used copy
    ],
    // Beside the program too, where people can open them.
    extraFiles: [{ from: 'LICENSE', to: 'LICENSE.txt' }, 'LICENSE-EXCEPTION.md', { from: 'licenses', to: 'licenses' }],
    asarUnpack: ['tools/**'], // PowerShell cannot read inside the package
    electronLanguages: ['en-US'],
    npmRebuild: false,
    // The installed program runs only Star Glass; it cannot be borrowed as a general Node.js.
    electronFuses: { runAsNode: false, enableNodeOptionsEnvironmentVariable: false, enableNodeCliInspectArguments: false, onlyLoadAppFromAsar: true },
    win: { icon: 'desktop/icon.ico' },
    nsis: {
      oneClick: false, perMachine: false, allowElevation: false, packElevateHelper: false, // for this user only, so no administrator rights
      artifactName: 'Star-Glass-Setup-${version}.${ext}',
      shortcutName: 'Star Glass',
      deleteAppDataOnUninstall: false,
      differentialPackage: false,
      include: 'desktop/installer.nsh',
    },
  },
});
for (const f of made) console.log(`${f} (${(fs.statSync(f).size / 1e6).toFixed(1)} MB)`);
