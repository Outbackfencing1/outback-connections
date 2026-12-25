import { describe, expect, it } from "vitest";
import { stripImageMetadata } from "@/lib/strip-image-metadata";

const enc = (s: string) => Array.from(s, (c) => c.charCodeAt(0));
const bytes = (...parts: (number | number[])[]) => Uint8Array.from(parts.flat());
const has = (b: Uint8Array, s: string) => Buffer.from(b).includes(Buffer.from(s, "latin1"));
const be16 = (n: number) => [(n >> 8) & 0xff, n & 0xff];
const be32 = (n: number) => [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
const le32 = (n: number) => [n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff, (n >>> 24) & 0xff];

// JPEG segment: marker + 2-byte length (counts itself) + payload
const seg = (marker: number, payload: number[]) => [0xff, marker, ...be16(payload.length + 2), ...payload];

function jpeg(withTrailer = true): Uint8Array {
  return bytes(
    [0xff, 0xd8],
    seg(0xe0, [...enc("JFIF\0"), 1, 1, 0, 0, 1, 0, 1, 0, 0]),
    seg(0xe1, [...enc("Exif\0\0"), ...enc("GPS-LAT-33.28")]),
    seg(0xe1, enc("http://ns.adobe.com/xap/1.0/\0<x:xmpmeta>GPS</x:xmpmeta>")),
    seg(0xe2, [...enc("ICC_PROFILE\0"), 1, 1, 9, 9]),
    seg(0xed, enc("Photoshop 3.0\0IPTC-CITY")),
    seg(0xfe, enc("a comment")),
    seg(0xdb, [0, 1, 2, 3]),
    seg(0xda, [1, 1, 0, 0, 63, 0]),
    [0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56], // entropy data with a stuffed byte and a restart
    [0xff, 0xd9],
    withTrailer ? enc("TRAILER-GPS-VIDEO") : []
  );
}

describe("stripImageMetadata: JPEG", () => {
  it("drops EXIF, XMP, IPTC, comments and anything after EOI; keeps JFIF, ICC, tables and the scan", () => {
    const out = stripImageMetadata(jpeg(), "image/jpeg")!;
    expect(out).not.toBeNull();
    for (const gone of ["Exif", "GPS", "xmpmeta", "IPTC", "a comment", "TRAILER"]) expect(has(out, gone)).toBe(false);
    for (const kept of ["JFIF", "ICC_PROFILE"]) expect(has(out, kept)).toBe(true);
    expect(Array.from(out.subarray(0, 2))).toEqual([0xff, 0xd8]);
    expect(Array.from(out.subarray(-2))).toEqual([0xff, 0xd9]);
    // the scan's data is copied byte for byte
    expect(Buffer.from(out).includes(Buffer.from([0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56]))).toBe(true);
  });

  it("is idempotent", () => {
    const once = stripImageMetadata(jpeg(), "image/jpeg")!;
    expect(Array.from(stripImageMetadata(once, "image/jpeg")!)).toEqual(Array.from(once));
  });

  it("keeps APP0 only when it is JFIF or JFXX", () => {
    const j = bytes(
      [0xff, 0xd8],
      seg(0xe0, [...enc("JFIF\0"), 1, 1, 0, 0, 1, 0, 1, 0, 0]),
      seg(0xe0, enc("JFXX\0\x10")),
      seg(0xe0, enc("ODD0\0GPS-IN-APP0")),
      seg(0xeb, enc("JP\0\0c2pa-manifest-GPS")), // APP11, where JPEG keeps C2PA
      seg(0xda, [1, 1, 0, 0, 63, 0]),
      [0x12, 0x34],
      [0xff, 0xd9]
    );
    const out = stripImageMetadata(j, "image/jpeg")!;
    expect(out).not.toBeNull();
    expect(has(out, "JFIF")).toBe(true);
    expect(has(out, "JFXX")).toBe(true);
    for (const gone of ["ODD0", "GPS", "c2pa"]) expect(has(out, gone)).toBe(false);
  });

  it("refuses a truncated file (no end marker) and a file that isn't a JPEG", () => {
    const j = jpeg(false);
    expect(stripImageMetadata(j.subarray(0, j.length - 2), "image/jpeg")).toBeNull();
    expect(stripImageMetadata(bytes(enc("not an image at all")), "image/jpeg")).toBeNull();
  });
});

function pngChunk(type: string, data: number[]) {
  return [...be32(data.length), ...enc(type), ...data, 0, 0, 0, 0];
}
const PNG_SIMPLE = bytes(
  [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  pngChunk("IHDR", [0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0]),
  pngChunk("IDAT", [1, 2, 3]),
  pngChunk("IEND", [])
);
const PNG = bytes(
  [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  pngChunk("IHDR", [0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0]),
  pngChunk("tEXt", enc("Comment\0GPS-LAT")),
  pngChunk("eXIf", enc("MM\0*EXIF-GPS")),
  pngChunk("iTXt", enc("XML:com.adobe.xmp\0\0\0\0\0xmp")),
  pngChunk("caBX", enc("c2pa-manifest-GPS")), // C2PA
  pngChunk("zxIf", enc("old-exif-GPS")), // pre-standard EXIF name
  pngChunk("prVt", enc("private-GPS")), // any private chunk
  pngChunk("iCCP", enc("icc\0\0profile")),
  pngChunk("IDAT", [1, 2, 3]),
  pngChunk("IEND", []),
  enc("AFTER-IEND-GPS")
);

describe("stripImageMetadata: PNG", () => {
  it("keeps only image and colour chunks: text, EXIF, C2PA, private chunks and trailing data go", () => {
    const out = stripImageMetadata(PNG, "image/png")!;
    expect(out).not.toBeNull();
    for (const gone of ["tEXt", "eXIf", "iTXt", "caBX", "zxIf", "prVt", "GPS", "AFTER"]) expect(has(out, gone)).toBe(false);
    for (const kept of ["IHDR", "iCCP", "IDAT", "IEND"]) expect(has(out, kept)).toBe(true);
    expect(Array.from(stripImageMetadata(out, "image/png")!)).toEqual(Array.from(out)); // idempotent
  });

  it("refuses a PNG with no IEND, and PNG bytes declared as JPEG", () => {
    expect(stripImageMetadata(PNG_SIMPLE, "image/png")).not.toBeNull();
    expect(stripImageMetadata(PNG_SIMPLE.subarray(0, PNG_SIMPLE.length - 12), "image/png")).toBeNull();
    expect(stripImageMetadata(PNG, "image/jpeg")).toBeNull();
  });
});

function riffChunk(fourcc: string, data: number[]) {
  return [...enc(fourcc), ...le32(data.length), ...data, ...(data.length % 2 ? [0] : [])];
}
function riff(chunks: number[][]): Uint8Array {
  const body = [...enc("WEBP"), ...chunks.flat()];
  return bytes(enc("RIFF"), le32(body.length), body);
}
function webp(): Uint8Array {
  return riff([
    riffChunk("VP8X", [0x0c | 0x10, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
    riffChunk("VP8L", [1, 2, 3]),
    riffChunk("EXIF", enc("EXIF-GPS")),
    riffChunk("XMP ", enc("<xmp>GPS</xmp>")),
    riffChunk("C2PA", enc("c2pa-manifest-GPS")),
    riffChunk("ZZZZ", enc("unknown-GPS")),
  ]);
}

describe("stripImageMetadata: WebP", () => {
  it("drops EXIF and XMP chunks, clears their VP8X flags and fixes the RIFF size", () => {
    const out = stripImageMetadata(webp(), "image/webp")!;
    expect(out).not.toBeNull();
    expect(has(out, "EXIF")).toBe(false);
    expect(has(out, "GPS")).toBe(false);
    expect(has(out, "VP8L")).toBe(true);
    const view = new DataView(out.buffer, out.byteOffset, out.byteLength);
    expect(view.getUint32(4, true)).toBe(out.length - 8);
    // VP8X payload starts at 12 + 8; only the alpha flag (0x10) is left
    expect(out[20]).toBe(0x10);
  });

  it("drops C2PA and unknown chunks too", () => {
    const out = stripImageMetadata(webp(), "image/webp")!;
    for (const gone of ["C2PA", "ZZZZ", "c2pa", "unknown"]) expect(has(out, gone)).toBe(false);
    expect(Array.from(stripImageMetadata(out, "image/webp")!)).toEqual(Array.from(out)); // idempotent
  });

  it("keeps a simple lossy WebP's bitstream ('VP8 ' with its space), odd size padded", () => {
    const lossy = riff([riffChunk("VP8 ", [9, 8, 7, 6, 5]), riffChunk("EXIF", enc("EXIF-GPS"))]);
    const out = stripImageMetadata(lossy, "image/webp")!;
    expect(out).not.toBeNull();
    expect(has(out, "VP8 ")).toBe(true);
    expect(Buffer.from(out).includes(Buffer.from([9, 8, 7, 6, 5, 0]))).toBe(true);
    expect(has(out, "GPS")).toBe(false);
  });

  it("refuses an animated WebP, a WebP with no image data, and an unknown type", () => {
    const animated = riff([
      riffChunk("VP8X", [0x02, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
      riffChunk("ANIM", [0, 0, 0, 0, 0, 0]),
      riffChunk("ANMF", [...new Array(16).fill(0), ...riffChunk("VP8L", [1, 2, 3])]),
    ]);
    expect(stripImageMetadata(animated, "image/webp")).toBeNull();
    expect(stripImageMetadata(riff([riffChunk("EXIF", enc("EXIF-GPS"))]), "image/webp")).toBeNull();
    expect(stripImageMetadata(webp(), "image/gif")).toBeNull();
  });
});
