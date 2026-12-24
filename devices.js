// Sizes are CSS pixels, portrait for phones/tablets. `bars` is the approximate height
// taken by the status bar and browser toolbars, so tests see what a visitor really sees.
const d = (id, name, group, os, w, h, dpr, bars, quick = false) => ({ id, name, group, os, w, h, dpr, bars, quick });

export const DEVICES = [
  d('iphone-se', 'iPhone SE / 8', 'iPhone', 'ios', 375, 667, 2, 114, true),
  d('iphone-13-mini', 'iPhone 13 mini / 12 mini', 'iPhone', 'ios', 375, 812, 3, 183),
  d('iphone-11', 'iPhone 11 / XR', 'iPhone', 'ios', 414, 896, 2, 181),
  d('iphone-14', 'iPhone 14 / 13 / 12', 'iPhone', 'ios', 390, 844, 3, 180),
  d('iphone-16', 'iPhone 16 / 15', 'iPhone', 'ios', 393, 852, 3, 193, true),
  d('iphone-17', 'iPhone 17 / 17 Pro / 16 Pro', 'iPhone', 'ios', 402, 874, 3, 193),
  d('iphone-air', 'iPhone Air', 'iPhone', 'ios', 420, 912, 3, 193),
  d('iphone-16-plus', 'iPhone 16 Plus / 15 Pro Max', 'iPhone', 'ios', 430, 932, 3, 193),
  d('iphone-17-pro-max', 'iPhone 17 Pro Max / 16 Pro Max', 'iPhone', 'ios', 440, 956, 3, 193, true),

  d('android-small', 'Small Android (320 wide)', 'Android phone', 'android', 320, 640, 2, 100),
  d('android-budget', 'Budget Android (Redmi, Realme, Galaxy A0x)', 'Android phone', 'android', 360, 800, 2, 100, true),
  d('galaxy-s25', 'Galaxy S25 / S24 / S23', 'Android phone', 'android', 360, 780, 3, 100),
  d('galaxy-s25-ultra', 'Galaxy S25 Ultra / S24 Ultra', 'Android phone', 'android', 384, 832, 3.75, 100),
  d('redmi-note', 'Redmi Note / Poco', 'Android phone', 'android', 393, 873, 2.75, 100),
  d('pixel-9', 'Pixel 9 / 10', 'Android phone', 'android', 412, 924, 2.625, 100, true),
  d('oneplus', 'OnePlus 12 / 13', 'Android phone', 'android', 412, 905, 3.5, 100),
  d('pixel-9-pro-xl', 'Pixel 9 Pro XL', 'Android phone', 'android', 448, 997, 3, 100),

  d('fold-closed', 'Galaxy Z Fold5, closed', 'Foldable', 'android', 344, 882, 2.625, 100, true),
  d('fold-open', 'Galaxy Z Fold5, open', 'Foldable', 'android', 690, 829, 2.625, 110),
  d('flip', 'Galaxy Z Flip', 'Foldable', 'android', 360, 880, 3, 100),

  d('ipad-mini', 'iPad mini', 'Tablet', 'ipados', 744, 1133, 2, 94),
  d('ipad-9', 'iPad 9th gen', 'Tablet', 'ipados', 810, 1080, 2, 94),
  d('ipad-air', 'iPad Air 11 / iPad 10th gen', 'Tablet', 'ipados', 820, 1180, 2, 94, true),
  d('ipad-pro-11', 'iPad Pro 11', 'Tablet', 'ipados', 834, 1210, 2, 94),
  d('ipad-pro-13', 'iPad Pro 13', 'Tablet', 'ipados', 1032, 1376, 2, 94),
  d('android-tab-small', 'Small Android tablet (600 wide)', 'Tablet', 'android-tablet', 600, 960, 2, 110),
  d('galaxy-tab', 'Galaxy Tab S9 / A9+', 'Tablet', 'android-tablet', 800, 1280, 2, 110, true),

  d('laptop-1280', 'Small laptop 1280 x 720', 'Laptop & desktop', 'windows', 1280, 720, 1.5, 130),
  d('laptop-1366', 'Common laptop 1366 x 768', 'Laptop & desktop', 'windows', 1366, 768, 1, 130, true),
  d('macbook-air', 'MacBook Air 13', 'Laptop & desktop', 'mac', 1440, 900, 2, 150),
  d('macbook-pro-14', 'MacBook Pro 14', 'Laptop & desktop', 'mac', 1512, 982, 2, 150),
  d('laptop-1536', 'Full HD laptop at 125% (1536 x 864)', 'Laptop & desktop', 'windows', 1536, 864, 1.25, 130),
  d('desktop-1920', 'Full HD desktop 1920 x 1080', 'Laptop & desktop', 'windows', 1920, 1080, 1, 130, true),
  d('desktop-2560', 'QHD / 27-inch 2560 x 1440', 'Laptop & desktop', 'windows', 2560, 1440, 1, 130),
  d('ultrawide', 'Ultrawide 3440 x 1440', 'Laptop & desktop', 'windows', 3440, 1440, 1, 130),
];

// `on`: which systems really have this browser. Apple phones force WebKit on every browser.
const APPLE = ['ios', 'ipados', 'mac'], DROID = ['android', 'android-tablet'], PC = ['windows', 'mac'];
export const BROWSERS = [
  { id: 'default', name: "Device's usual browser", on: [...APPLE, ...DROID, 'windows'] },
  { id: 'chrome', name: 'Chrome', on: ['ios', 'ipados', ...DROID, ...PC] },
  { id: 'safari', name: 'Safari', on: APPLE },
  { id: 'firefox', name: 'Firefox', on: ['ios', 'ipados', ...DROID, ...PC] },
  { id: 'edge', name: 'Edge', on: ['ios', 'ipados', ...DROID, ...PC] },
  { id: 'samsung', name: 'Samsung Internet', on: DROID },
  { id: 'instagram', name: 'Inside Instagram', on: ['ios', 'android'] },
];

export const PRESETS = {
  quick: x => x.quick,
  all: () => true,
  iphone: x => x.group === 'iPhone',
  android: x => x.group === 'Android phone',
  foldable: x => x.group === 'Foldable',
  phones: x => ['iPhone', 'Android phone', 'Foldable'].includes(x.group),
  tablets: x => x.group === 'Tablet',
  desktops: x => x.group === 'Laptop & desktop',
};

export function pickDevices(list) {
  const out = new Set();
  for (const key of list) {
    if (Object.hasOwn(PRESETS, key)) DEVICES.filter(PRESETS[key]).forEach(x => out.add(x));
    else {
      const hit = DEVICES.find(x => x.id === key);
      if (!hit) throw new Error(`Unknown device "${key}". Run: node lab.js --list`);
      out.add(hit);
    }
  }
  return DEVICES.filter(x => out.has(x));
}

export function resolveBrowser(device, id) {
  const real = id === 'default' ? (APPLE.includes(device.os) ? 'safari' : 'chrome') : id;
  const b = BROWSERS.find(x => x.id === real);
  if (!b) throw new Error(`Unknown browser "${id}"`);
  return b.on.includes(device.os) ? b : null;
}

/** Which engine to launch, and the browser identity string the site should receive. */
export function profile(device, browser, versions) {
  const { os } = device, id = browser.id;
  const cv = versions.chromium, fv = versions.firefox;
  const apple = os === 'ios' || os === 'ipados';
  if (apple || id === 'safari') {
    const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)';
    const ios = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
    const base = os === 'ios' ? ios : mac;
    const tail = {
      safari: os === 'ios' ? 'Version/26.0 Mobile/15E148 Safari/604.1' : 'Version/26.0 Safari/605.1.15',
      chrome: `CriOS/${cv}.0.0.0 Mobile/15E148 Safari/604.1`,
      firefox: `FxiOS/${fv}.0 Mobile/15E148 Safari/605.1.15`,
      edge: `Version/18.0 EdgiOS/${cv}.0.0.0 Mobile/15E148 Safari/604.1`,
      instagram: 'Mobile/15E148 Instagram 390.0.0.0 (iPhone16,1; iOS 18_6; en_US; scale=3.00)',
    }[id];
    return { engine: 'webkit', userAgent: `${base} ${tail}` };
  }
  if (id === 'firefox') {
    const sys = os.startsWith('android') ? 'Android 15; Mobile' : os === 'mac' ? 'Macintosh; Intel Mac OS X 10.15' : 'Windows NT 10.0; Win64; x64';
    const gecko = os.startsWith('android') ? `${fv}.0` : '20100101';
    return { engine: 'firefox', userAgent: `Mozilla/5.0 (${sys}; rv:${fv}.0) Gecko/${gecko} Firefox/${fv}.0` };
  }
  const sys = { windows: 'Windows NT 10.0; Win64; x64', mac: 'Macintosh; Intel Mac OS X 10_15_7' }[os] ?? 'Linux; Android 10; K';
  const mob = os === 'android' ? ' Mobile' : '';
  let ua = `Mozilla/5.0 (${sys}) AppleWebKit/537.36 (KHTML, like Gecko) `;
  if (id === 'samsung') ua += `SamsungBrowser/28.0 Chrome/130.0.0.0${mob} Safari/537.36`;
  else if (id === 'instagram') ua += `Version/4.0 Chrome/${cv}.0.0.0 Mobile Safari/537.36 Instagram 390.0.0.0 Android (35/15; 420dpi; 1080x2400; samsung; SM-S931B; en_US)`;
  else ua += `Chrome/${cv}.0.0.0${mob} Safari/537.36` + (id === 'edge' ? ` ${os.startsWith('android') ? 'EdgA' : 'Edg'}/${cv}.0.0.0` : '');
  // On desktop use the real installed Chrome / Edge when present.
  const channel = PC.includes(os) ? { chrome: 'chrome', edge: 'msedge' }[id] : undefined;
  return { engine: 'chromium', channel, userAgent: ua };
}
