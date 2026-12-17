import { mkdir, writeFile } from 'node:fs/promises'
import sharp from 'sharp'
import pngToIco from 'png-to-ico'

const output = 'public'
const green = '#254e3b'
const lightMark = '#254e3b'
const darkMark = '#dce9df'
const markSvg = (size, fill) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64"><text x="32" y="51" text-anchor="middle" font-family="Georgia,serif" font-size="58" font-style="italic" font-weight="700" fill="${fill}">s</text></svg>`
const squareSvg = (size, markSize, fill) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><rect width="${size}" height="${size}" fill="${green}"/><text x="${size/2}" y="${size*.77}" text-anchor="middle" font-family="Georgia,serif" font-size="${markSize}" font-style="italic" font-weight="700" fill="${fill}">s</text></svg>`
const render = (svg, size) => sharp(Buffer.from(svg)).resize(size, size).png().toBuffer()
await mkdir(`${output}/icons`, { recursive: true })
for (const size of [16, 32, 48, 192, 512]) await writeFile(`${output}/favicon-${size}.png`, await render(markSvg(size, lightMark), size))
const ico = await pngToIco(await Promise.all([16, 32, 48].map((size) => render(markSvg(size, lightMark), size))))
await writeFile(`${output}/favicon.ico`, ico)
await writeFile(`${output}/icons/apple-touch-icon.png`, await render(squareSvg(180, 144, '#ffffff'), 180))
await writeFile(`${output}/icons/icon-192.png`, await render(markSvg(192, lightMark), 192))
await writeFile(`${output}/icons/icon-512.png`, await render(markSvg(512, lightMark), 512))
await writeFile(`${output}/icons/icon-maskable-512.png`, await render(squareSvg(512, 360, '#ffffff'), 512))
await writeFile(`${output}/favicon.svg`, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><style>text{fill:${lightMark}}@media(prefers-color-scheme:dark){text{fill:${darkMark}}}</style><text x="32" y="51" text-anchor="middle" font-family="Georgia,serif" font-size="58" font-style="italic" font-weight="700">s</text></svg>`)
console.log('Generated transparent favicon fallbacks and full-bleed app icons.')
