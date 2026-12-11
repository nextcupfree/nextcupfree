import { crc32 } from "node:zlib";
import { describe, expect, it } from "vitest";
import { writeZip } from "./zip.ts";

/** Reads the local file entries of a STORE zip, checking each CRC and the end record's count. */
function readStored(zip: Uint8Array): Map<string, Uint8Array> {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const out = new Map<string, Uint8Array>();
  let at = 0;
  while (view.getUint32(at, true) === 0x04034b50) {
    expect(view.getUint16(at + 8, true)).toBe(0);
    const crc = view.getUint32(at + 14, true);
    const size = view.getUint32(at + 18, true);
    const nameLength = view.getUint16(at + 26, true);
    const extraLength = view.getUint16(at + 28, true);
    const name = new TextDecoder().decode(zip.subarray(at + 30, at + 30 + nameLength));
    const start = at + 30 + nameLength + extraLength;
    const data = zip.subarray(start, start + size);
    expect(crc32(data)).toBe(crc);
    out.set(name, data);
    at = start + size;
  }
  const end = zip.length - 22;
  expect(view.getUint32(end, true)).toBe(0x06054b50);
  expect(view.getUint16(end + 10, true)).toBe(out.size);
  return out;
}

describe("writeZip", () => {
  it("stores every entry with its CRC and a central directory", () => {
    const entries = [
      { name: "pass.json", bytes: new TextEncoder().encode('{"formatVersion":1}') },
      { name: "icon.png", bytes: new Uint8Array([137, 80, 78, 71, 0, 255]) },
      { name: "empty", bytes: new Uint8Array() },
    ];
    const files = readStored(writeZip(entries));
    expect([...files.keys()]).toEqual(["pass.json", "icon.png", "empty"]);
    for (const e of entries) expect([...(files.get(e.name) ?? [])]).toEqual([...e.bytes]);
  });

  it("rejects a duplicate name", () => {
    expect(() => writeZip([{ name: "a", bytes: new Uint8Array() }, { name: "a", bytes: new Uint8Array() }])).toThrow(/duplicate/);
  });
});
