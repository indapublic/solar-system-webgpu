// node tools/terrain.mjs ldem_16.img megt90n000eb.img (Node 22.2+)
// PDS links, coordinate systems and units are in ATTRIBUTION.md.
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { crc32, deflateSync } from 'node:zlib';

const width = 2880, height = 1440;
async function grid(path, hash) {
  const data = await readFile(path);
  if (data.length !== width*height*8 || createHash('sha256').update(data).digest('hex') !== hash)
    throw Error('Unexpected PDS grid: ' + path);
  return data;
}
const moon = await grid(process.argv[2], 'a511e40d7a3ea3275945b4da2a1df377133264fab0be94b7434b1cf8907254cb');
const mars = await grid(process.argv[3], 'd18d9b9ab8c5516d02e157dd2cde0f1d0d160c21940e953ba22391269a545e7b');

// PNG RGB8, north first. Average 2x2 samples and center longitude 0 on the map.
// R = lunar height (96 m/step), G = Mars (128 m/step). B reserved.
const stride = width*3+1;
const rows = Buffer.alloc(stride*height);
for (let y=0; y<height; y++) {
  rows[y*stride] = 1; // PNG Sub filter
  let prevMoon=0, prevMars=0;
  for (let x=0; x<width; x++) {
    const pos = (2*y*width + (x+width/2)%width)*4;
    let m=0, r=0;
    for (const offset of [0,2,width*4,width*4+2]) {
      m += moon.readInt16LE(pos+offset);
      r += mars.readInt16BE(pos+offset);
    }
    const a = Math.round(m*0.5/4/96)+128;
    const b = Math.round(r/4/128)+70;
    if (a<0 || a>255 || b<0 || b>255) throw Error('Height out of range');
    const i = y*stride+1+x*3;
    rows[i] = a-prevMoon;
    rows[i+1] = b-prevMars;
    prevMoon=a; prevMars=b;
  }
}
function chunk(type, data) {
  const bytes = Buffer.alloc(data.length+12);
  bytes.writeUInt32BE(data.length);
  bytes.write(type,4);
  data.copy(bytes,8);
  bytes.writeUInt32BE(crc32(bytes.subarray(4,-4)),bytes.length-4);
  return bytes;
}
const header = Buffer.alloc(13);
header.writeUInt32BE(width);
header.writeUInt32BE(height,4);
header[8]=8; header[9]=2;
await writeFile(new URL('../assets/terrain.png', import.meta.url), Buffer.concat([
  Buffer.from('89504e470d0a1a0a','hex'), chunk('IHDR',header),
  chunk('IDAT',deflateSync(rows,{level:9})), chunk('IEND',Buffer.alloc(0)),
]));
