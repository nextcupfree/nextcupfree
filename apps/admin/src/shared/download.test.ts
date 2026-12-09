import { afterEach, describe, expect, it, vi } from "vitest";
import { saveTextFile } from "./download.ts";

describe("saveTextFile", () => {
  afterEach(() => vi.restoreAllMocks());

  it("downloads the text through a temporary link and frees the URL", async () => {
    const blobs: Blob[] = [];
    const create = vi.fn((blob: Blob) => {
      blobs.push(blob);
      return "blob:file-1";
    });
    const revoke = vi.fn();
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke });
    const clicked: HTMLAnchorElement[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push(this);
    });

    saveTextFile("report.csv", "﻿a;b\r\n", "text/csv;charset=utf-8");

    expect(blobs).toHaveLength(1);
    expect(blobs[0]?.type).toBe("text/csv;charset=utf-8");
    expect(new Uint8Array(await blobs[0]!.arrayBuffer()).slice(0, 3)).toEqual(new Uint8Array([0xef, 0xbb, 0xbf]));
    expect(clicked).toHaveLength(1);
    expect(clicked[0]?.download).toBe("report.csv");
    expect(clicked[0]?.href).toBe("blob:file-1");
    expect(clicked[0]?.isConnected).toBe(false);
    expect(revoke).toHaveBeenCalledWith("blob:file-1");
  });
});
