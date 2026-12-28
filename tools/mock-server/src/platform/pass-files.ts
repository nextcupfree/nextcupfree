// Files of an Apple Wallet pass. Imported as `#pass-files`; browsers get `pass-files.browser.ts`.
import { createHash } from "node:crypto";
import { crc32, deflateSync } from "node:zlib";
import { utf8 } from "./bytes.ts";
import { writeZip, type ZipEntry } from "./zip.ts";

/** A 1×1 PNG of a color: the icon and logo of a pass without a usable logo. */
export function solidPng({ r, g, b }: { r: number; g: number; b: number }): Uint8Array {
  const chunk = (type: string, data: Buffer) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(data.length, 0);
    head.write(type, 4, "ascii");
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
    return Buffer.concat([head, data, crc]);
  };
  const ihdr = Buffer.from([0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0]);
  const idat = deflateSync(Buffer.from([0, r, g, b]));
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return new Uint8Array(Buffer.concat([signature, chunk("IHDR", ihdr), chunk("IDAT", idat), chunk("IEND", Buffer.alloc(0))]));
}

/** The .pkpass archive: the files, their manifest and the signature. */
export function passZip(files: readonly ZipEntry[], signature: Uint8Array): Uint8Array {
  const manifest = Object.fromEntries(files.map((f) => [f.name, createHash("sha1").update(f.bytes).digest("hex")]));
  return writeZip([...files, { name: "manifest.json", bytes: utf8(JSON.stringify(manifest)) }, { name: "signature", bytes: signature }]);
}
