const fs = require('node:fs/promises');
const path = require('node:path');
const { app, BrowserWindow } = require('electron');

const rootDir = path.resolve(__dirname, '..');
const svgPath = path.join(rootDir, 'resources', 'icons', 'pi-icon.svg');
const outDir = path.join(rootDir, 'resources', 'icons');

const SIZES = [512, 256, 128, 64, 48, 32, 16];
const ICO_SIZES = [256, 128, 64, 48, 32, 16];

/**
 * Build a Windows .ico file containing PNG-compressed images for each size.
 * Windows Vista+ supports PNG payloads directly inside ICO entries.
 */
function buildIco(entries) {
  const count = entries.length;
  const headerSize = 6;
  const dirEntrySize = 16;
  const headerAndDirSize = headerSize + dirEntrySize * count;

  const totalSize = entries.reduce((sum, entry) => sum + entry.buffer.length, headerAndDirSize);
  const ico = Buffer.alloc(totalSize);

  // ICONDIR header
  ico.writeUInt16LE(0, 0); // reserved
  ico.writeUInt16LE(1, 2); // type: 1 = icon
  ico.writeUInt16LE(count, 4); // image count

  let offset = headerAndDirSize;
  for (let i = 0; i < count; i++) {
    const { size, buffer } = entries[i];
    const dirOffset = headerSize + i * dirEntrySize;
    ico.writeUInt8(size >= 256 ? 0 : size, dirOffset); // width (0 means 256)
    ico.writeUInt8(size >= 256 ? 0 : size, dirOffset + 1); // height (0 means 256)
    ico.writeUInt8(0, dirOffset + 2); // color palette
    ico.writeUInt8(0, dirOffset + 3); // reserved
    ico.writeUInt16LE(1, dirOffset + 4); // color planes
    ico.writeUInt16LE(32, dirOffset + 6); // bits per pixel
    ico.writeUInt32LE(buffer.length, dirOffset + 8); // bytes in res
    ico.writeUInt32LE(offset, dirOffset + 12); // offset

    buffer.copy(ico, offset);
    offset += buffer.length;
  }

  return ico;
}

async function renderSvgToPngs(svgText) {
  const win = new BrowserWindow({
    width: 512,
    height: 512,
    show: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true
    }
  });

  const html = `<!DOCTYPE html>
<html>
  <body style="margin:0;background:transparent;">
    <script>
      window.renderSizes = async (svgBase64, sizes) => {
        const img = new Image();
        await new Promise((resolve, reject) => {
          img.onload = resolve;
          img.onerror = (e) => reject(new Error('Image load failed'));
          img.src = 'data:image/svg+xml;base64,' + svgBase64;
        });
        const results = {};
        for (const size of sizes) {
          const canvas = document.createElement('canvas');
          canvas.width = size;
          canvas.height = size;
          const ctx = canvas.getContext('2d');
          ctx.clearRect(0, 0, size, size);
          ctx.drawImage(img, 0, 0, size, size);
          const dataUrl = canvas.toDataURL('image/png');
          if (!dataUrl || !dataUrl.startsWith('data:image/png;base64,')) {
            throw new Error('Invalid dataUrl for size ' + size);
          }
          results[size] = dataUrl;
        }
        return results;
      };
    </script>
  </body>
</html>`;

  await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  const svgBase64 = Buffer.from(svgText, 'utf8').toString('base64');
  const dataUrls = await win.webContents.executeJavaScript(
    `window.renderSizes(${JSON.stringify(svgBase64)}, ${JSON.stringify(SIZES)})`
  );

  const buffers = new Map();
  for (const size of SIZES) {
    const base64 = dataUrls[size].replace(/^data:image\/png;base64,/, '');
    buffers.set(size, Buffer.from(base64, 'base64'));
  }
  return { buffers, win };
}

app.on('window-all-closed', (e) => e.preventDefault());

app.whenReady().then(async () => {
  let win;
  try {
    const svgText = await fs.readFile(svgPath, 'utf8');
    const result = await renderSvgToPngs(svgText);
    const pngBuffers = result.buffers;
    win = result.win;

    await fs.mkdir(outDir, { recursive: true });

    await fs.writeFile(path.join(outDir, 'icon.png'), pngBuffers.get(512));
    await fs.writeFile(path.join(outDir, 'icon-256.png'), pngBuffers.get(256));

    const icoEntries = ICO_SIZES.map((size) => ({
      size,
      buffer: pngBuffers.get(size)
    }));
    const icoBuffer = buildIco(icoEntries);
    await fs.writeFile(path.join(outDir, 'icon.ico'), icoBuffer);

    win.destroy();
    app.exit(0);
  } catch (err) {
    if (win) win.destroy();
    console.error('Failed to generate icons:', err);
    app.exit(1);
  }
});
