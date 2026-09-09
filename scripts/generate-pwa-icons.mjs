import sharp from 'sharp';

const canvas = 512;
const icon = `
<svg width="${canvas}" height="${canvas}" viewBox="0 0 ${canvas} ${canvas}" xmlns="http://www.w3.org/2000/svg">
  <rect width="512" height="512" rx="112" fill="#246BCE"/>
  <circle cx="256" cy="256" r="154" fill="#3F8BEA"/>
  <rect x="222" y="132" width="68" height="248" rx="34" fill="#FFFFFF"/>
  <rect x="132" y="222" width="248" height="68" rx="34" fill="#FFFFFF"/>
  <circle cx="368" cy="368" r="43" fill="#18866B" stroke="#FFFFFF" stroke-width="14"/>
</svg>`;

const targets = [
  ['public/pwa-icon-192.png', 192],
  ['public/pwa-icon-512.png', 512],
  ['public/pwa-icon-maskable-512.png', 512],
  ['public/apple-touch-icon.png', 180],
  ['public/favicon-32.png', 32],
];

await Promise.all(targets.map(([path, size]) => sharp(Buffer.from(icon)).resize(size, size).png({ compressionLevel: 9 }).toFile(path)));
