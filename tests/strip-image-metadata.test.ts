import { readFileSync } from "node:fs";
import path from "node:path";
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

  it("refuses a truncated file (no end marker) and a file that isn't a JPEG", () => {
    const j = jpeg(false);
    expect(stripImageMetadata(j.subarray(0, j.length - 2), "image/jpeg")).toBeNull();
    expect(stripImageMetadata(bytes(enc("not an image at all")), "image/jpeg")).toBeNull();
  });
});

function pngChunk(type: string, data: number[]) {
  return [...be32(data.length), ...enc(type), ...data, 0, 0, 0, 0];
}
const PNG = bytes(
  [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  pngChunk("IHDR", [0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0]),
  pngChunk("tEXt", enc("Comment\0GPS-LAT")),
  pngChunk("eXIf", enc("MM\0*EXIF-GPS")),
  pngChunk("iTXt", enc("XML:com.adobe.xmp\0\0\0\0\0xmp")),
  pngChunk("IDAT", [1, 2, 3]),
  pngChunk("IEND", [])
);

describe("stripImageMetadata: PNG", () => {
  it("drops tEXt, iTXt and eXIf chunks and keeps the image chunks", () => {
    const out = stripImageMetadata(PNG, "image/png")!;
    expect(out).not.toBeNull();
    for (const gone of ["tEXt", "eXIf", "iTXt", "GPS"]) expect(has(out, gone)).toBe(false);
    for (const kept of ["IHDR", "IDAT", "IEND"]) expect(has(out, kept)).toBe(true);
  });

  it("refuses a PNG with no IEND, and PNG bytes declared as JPEG", () => {
    expect(stripImageMetadata(PNG.subarray(0, PNG.length - 12), "image/png")).toBeNull();
    expect(stripImageMetadata(PNG, "image/jpeg")).toBeNull();
  });
});

function riffChunk(fourcc: string, data: number[]) {
  return [...enc(fourcc), ...le32(data.length), ...data, ...(data.length % 2 ? [0] : [])];
}
function webp(): Uint8Array {
  const body = [
    ...enc("WEBP"),
    ...riffChunk("VP8X", [0x0c | 0x10, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
    ...riffChunk("VP8L", [1, 2, 3]),
    ...riffChunk("EXIF", enc("EXIF-GPS")),
    ...riffChunk("XMP ", enc("<xmp>GPS</xmp>")),
  ];
  return bytes(enc("RIFF"), le32(body.length), body);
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

  it("refuses an unknown type", () => {
    expect(stripImageMetadata(webp(), "image/gif")).toBeNull();
  });
});

describe("no-account posts keep the mobile out of listings", () => {
  it("the quick post action writes no contact column on the listing", () => {
    const src = readFileSync(path.join(__dirname, "..", "app", "post", "quick-actions.ts"), "utf8");
    expect(src).toMatch(/contact_phone: null,/);
    expect(src).toMatch(/contact_email: null,/);
    expect(src).not.toMatch(/contact_phone: data\./);
  });
});
