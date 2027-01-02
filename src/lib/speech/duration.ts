const KBPS_V1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const KBPS_V2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
const RATES_V1 = [44100, 48000, 32000];

function wavSeconds(file: Buffer): number | null {
  let byteRate = 0;
  for (let at = 12; at + 8 <= file.length;) {
    const id = file.toString("latin1", at, at + 4);
    const size = file.readUInt32LE(at + 4);
    if (id === "fmt " && at + 20 <= file.length) byteRate = file.readUInt32LE(at + 16);
    // A recorder that streams leaves the size 0 or at its maximum: the data then runs to the end of the file.
    if (id === "data") return byteRate ? Math.min(size || Infinity, file.length - at - 8) / byteRate : null;
    at += 8 + size + (size % 2);
  }
  return null;
}

/** Adds up every frame, so a variable bitrate is measured right too. */
function mp3Seconds(file: Buffer): number | null {
  let at = 0;
  // ID3v2 tag: its size is 4 × 7 bits.
  if (file.length > 10 && file.toString("latin1", 0, 3) === "ID3") at = 10 + file.subarray(6, 10).reduce((sum, byte) => sum * 128 + (byte & 0x7f), 0);
  let seconds = 0;
  while (at + 4 <= file.length) {
    const [sync, head, rates] = [file[at], file[at + 1], file[at + 2]];
    const version = (head >> 3) & 3; // 3 = MPEG 1, 2 = MPEG 2, 0 = MPEG 2.5
    const v1 = version === 3;
    const kbps = (v1 ? KBPS_V1 : KBPS_V2)[rates >> 4];
    const rate = RATES_V1[(rates >> 2) & 3] / (v1 ? 1 : version === 2 ? 2 : 4);
    if (sync !== 0xff || (head & 0xe0) !== 0xe0 || version === 1 || ((head >> 1) & 3) !== 1 || !kbps || !rate) { at++; continue; }
    seconds += (v1 ? 1152 : 576) / rate;
    at += Math.floor(((v1 ? 144 : 72) * kbps * 1000) / rate) + ((rates >> 1) & 1);
  }
  return seconds || null;
}

/** Real length of a WAV or MP3 file, read from its bytes; null for other formats or an unreadable file. */
export function audioSeconds(file: Buffer): number | null {
  const magic = file.toString("latin1", 0, 4);
  if (magic === "RIFF") return wavSeconds(file);
  return magic.startsWith("ID3") || file[0] === 0xff ? mp3Seconds(file) : null;
}
