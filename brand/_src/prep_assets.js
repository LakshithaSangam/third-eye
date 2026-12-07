// Cuts the user's logo into slide-ready PNGs. The original has a slightly textured, vignetted
// cream backdrop; every near-backdrop pixel is flattened to the exact paper colour of the
// slides so the logo sits on a slide with no visible box around it.
const sharp = require("sharp");
const SRC = "logo2.webp";
const PAPER = [0xf2, 0xee, 0xeb];
const BG = [244, 240, 237]; // typical backdrop of the original

async function flattened(crop, outFile, outWidth) {
  const { data, info } = await sharp(SRC).extract(crop).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < data.length; i += 3) {
    const d = Math.max(Math.abs(data[i] - BG[0]), Math.abs(data[i + 1] - BG[1]), Math.abs(data[i + 2] - BG[2]));
    const w = Math.min(1, Math.max(0, (30 - d) / 18)); // d<=12 fully paper, d>=30 untouched
    for (let c = 0; c < 3; c++) data[i + c] = Math.round(data[i + c] * (1 - w) + PAPER[c] * w);
  }
  const out = await sharp(data, { raw: { width: info.width, height: info.height, channels: 3 } })
    .resize({ width: outWidth }).png().toBuffer();
  await sharp(out).toFile(outFile);
  return out;
}

(async () => {
  await flattened({ left: 150, top: 120, width: 1236, height: 800 }, "logo-full.png", 1700);
  const mark = await flattened({ left: 230, top: 170, width: 1070, height: 530 }, "eye-mark.png", 900);
  const W = 800, H = 420, R = 90;
  const tile = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="${W}" height="${H}" rx="${R}" fill="rgb(${PAPER.join(",")})"/></svg>`);
  const markSmall = await sharp(mark).resize({ width: 640 }).png().toBuffer();
  const mh = (await sharp(markSmall).metadata()).height;
  await sharp(tile).composite([{ input: markSmall, left: Math.round((W - 640) / 2), top: Math.round((H - mh) / 2) }]).png().toFile("badge.png");
  for (const f of ["logo-full.png", "eye-mark.png", "badge.png"]) {
    const md = await sharp(f).metadata();
    console.log(f, md.width + "x" + md.height);
  }
})();
