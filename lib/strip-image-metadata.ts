// lib/strip-image-metadata.ts
// Server-side removal of EXIF / XMP / IPTC / text metadata from a JPEG, PNG or
// WebP before it goes into the public listing-photos bucket. A phone photo's
// EXIF can carry the farm's GPS position. The browser already re-encodes each
// photo (lib/shrink-photo.ts), which drops EXIF, but it falls back to the
// original when it can't decode one, and a no-JavaScript post sends the
// original as is. So the server always strips too.
//
// Pure byte surgery, no image decoding: the pixels are untouched. Each format
// keeps only the parts it knows are image data or colour information (an
// allowlist), so a chunk we have never heard of, e.g. a C2PA manifest that
// can carry GPS, is dropped too. Returns null when the bytes are not a
// well-formed file of the declared type (or are an animated WebP); the
// caller then drops that photo rather than upload something it couldn't clean.
// (Dropping a JPEG's EXIF also drops its orientation tag; a photo the browser
// couldn't re-encode may then show on its side. Better than a GPS leak.)

export type PhotoType = "image/jpeg" | "image/png" | "image/webp";

export function stripImageMetadata(bytes: Uint8Array, type: string): Uint8Array | null {
  if (type === "image/jpeg") return isJpeg(bytes) ? stripJpeg(bytes) : null;
  if (type === "image/png") return isPng(bytes) ? stripPng(bytes) : null;
  if (type === "image/webp") return isWebp(bytes) ? stripWebp(bytes) : null;
  return null;
}

const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function isJpeg(b: Uint8Array): boolean {
  return b.length > 4 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
}
function isPng(b: Uint8Array): boolean {
  return b.length > 8 && PNG_SIG.every((v, i) => b[i] === v);
}
function ascii(b: Uint8Array, start: number, len: number): string {
  let s = "";
  for (let i = start; i < start + len && i < b.length; i++) s += String.fromCharCode(b[i]);
  return s;
}
function isWebp(b: Uint8Array): boolean {
  return b.length > 12 && ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 4) === "WEBP";
}

function concat(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

// ---------------------------------------------------------------- JPEG
// Keep: APP0 only when it is JFIF/JFXX, APP2 only when it is an ICC colour
// profile, APP14 (Adobe colour transform), and every non-APP segment (tables,
// frame and scan headers). Drop: other APP0, APP1 (EXIF, XMP), other APP2
// (FlashPix, MPF), APP3-APP13 (incl. APP11 C2PA and APP13 Photoshop/IPTC),
// APP15, COM. Anything after EOI (maker trailers, motion-photo video) goes.
function keepJpegSegment(b: Uint8Array, marker: number, start: number, end: number): boolean {
  if (marker === 0xe0) {
    const id = ascii(b, start + 4, 5);
    return id === "JFIF\u0000" || id === "JFXX\u0000";
  }
  if (marker === 0xee) return true;
  if (marker === 0xe2) return ascii(b, start + 4, 12) === "ICC_PROFILE\u0000";
  if (marker >= 0xe1 && marker <= 0xef) return false;
  if (marker === 0xfe) return false;
  return end > start;
}

function stripJpeg(b: Uint8Array): Uint8Array | null {
  const parts: Uint8Array[] = [b.subarray(0, 2)];
  let i = 2;
  while (i < b.length) {
    if (b[i] !== 0xff) return null;
    while (i + 1 < b.length && b[i + 1] === 0xff) i++; // fill bytes
    if (i + 1 >= b.length) return null;
    const marker = b[i + 1];
    if (marker === 0xd9) {
      parts.push(b.subarray(i, i + 2));
      return concat(parts);
    }
    if ((marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      parts.push(b.subarray(i, i + 2));
      i += 2;
      continue;
    }
    if (i + 3 >= b.length) return null;
    const segLen = (b[i + 2] << 8) | b[i + 3];
    if (segLen < 2) return null;
    const end = i + 2 + segLen;
    if (end > b.length) return null;
    if (marker === 0xda) {
      // Start of scan: copy the header, then the entropy-coded data up to the
      // next real marker (0xFF00 is a stuffed byte, 0xFFD0-D7 are restarts).
      let j = end;
      while (j < b.length) {
        if (b[j] === 0xff && j + 1 < b.length) {
          const n = b[j + 1];
          if (n === 0x00 || (n >= 0xd0 && n <= 0xd7) || n === 0xff) {
            j += n === 0xff ? 1 : 2;
            continue;
          }
          break;
        }
        j++;
      }
      if (j >= b.length) return null; // no EOI
      parts.push(b.subarray(i, j));
      i = j;
      continue;
    }
    if (keepJpegSegment(b, marker, i, end)) parts.push(b.subarray(i, end));
    i = end;
  }
  return null;
}

// ---------------------------------------------------------------- PNG
// Image data, colour and animation chunks only. Everything else (eXIf, the
// text chunks, tIME, C2PA caBX, private chunks) is dropped.
const PNG_KEEP = new Set([
  "IHDR", "PLTE", "IDAT", "IEND", "tRNS", "cHRM", "gAMA", "iCCP", "sBIT", "sRGB",
  "cICP", "mDCV", "cLLI", "bKGD", "hIST", "pHYs", "sPLT", "acTL", "fcTL", "fdAT",
]);

function stripPng(b: Uint8Array): Uint8Array | null {
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const parts: Uint8Array[] = [b.subarray(0, 8)];
  let i = 8;
  while (i + 12 <= b.length) {
    const len = view.getUint32(i);
    const type = ascii(b, i + 4, 4);
    const end = i + 12 + len;
    if (end > b.length) return null;
    if (PNG_KEEP.has(type)) parts.push(b.subarray(i, end));
    i = end;
    if (type === "IEND") return concat(parts);
  }
  return null;
}

// ---------------------------------------------------------------- WebP
// Still images only: the bitstream ("VP8 " lossy, note the space; "VP8L"
// lossless), its alpha, the extended header and the colour profile. Animated
// files (ANIM/ANMF) are refused: their frames can nest chunks this walk does
// not reach. Everything else (EXIF, XMP, C2PA, unknown) is dropped.
const WEBP_KEEP = new Set(["VP8 ", "VP8L", "VP8X", "ALPH", "ICCP"]);

function stripWebp(b: Uint8Array): Uint8Array | null {
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const chunks: Uint8Array[] = [];
  let hasImage = false;
  let i = 12;
  while (i + 8 <= b.length) {
    const fourcc = ascii(b, i, 4);
    const size = view.getUint32(i + 4, true);
    let end = i + 8 + size + (size & 1);
    if (end > b.length) {
      if (i + 8 + size === b.length) end = b.length; // last chunk without its pad byte
      else return null;
    }
    if (fourcc === "ANIM" || fourcc === "ANMF") return null;
    if (!WEBP_KEEP.has(fourcc)) {
      i = end;
      continue;
    }
    if (fourcc === "VP8 " || fourcc === "VP8L") hasImage = true;
    if (fourcc === "VP8X") {
      if (size < 1) return null;
      const copy = b.slice(i, end);
      copy[8] &= ~(0x08 | 0x04); // clear the EXIF and XMP flags
      chunks.push(copy);
    } else {
      chunks.push(b.subarray(i, end));
    }
    i = end;
  }
  if (i !== b.length || !hasImage) return null;
  const body = concat(chunks);
  const head = new Uint8Array(12);
  head.set(b.subarray(0, 4), 0);
  new DataView(head.buffer).setUint32(4, 4 + body.length, true);
  head.set(b.subarray(8, 12), 8);
  return concat([head, body]);
}
