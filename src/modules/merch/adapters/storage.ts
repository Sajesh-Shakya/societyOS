/** Storage seam for original artwork and preview snapshots. Private bucket; files are only served through API routes. */
import { merchConfig } from "../config";
import { supabaseAdmin } from "../server/db";

export interface StoredFile { bytes: Uint8Array; mime: string }
export interface StorageAdapter {
  put(path: string, bytes: Uint8Array, mime: string): Promise<void>;
  get(path: string): Promise<StoredFile | null>;
}

const g = globalThis as unknown as { __merchFiles?: Map<string, StoredFile> };

export const memoryStorage: StorageAdapter = {
  async put(path, bytes, mime) {
    (g.__merchFiles ??= new Map()).set(path, { bytes, mime });
  },
  async get(path) {
    return g.__merchFiles?.get(path) ?? null;
  },
};

export const supabaseStorage: StorageAdapter = {
  async put(path, bytes, mime) {
    const { error } = await supabaseAdmin()!.storage.from(merchConfig.storageBucket()).upload(path, bytes, { contentType: mime, upsert: false });
    if (error) throw new Error(`Artwork upload failed: ${error.message}`);
  },
  async get(path) {
    const { data, error } = await supabaseAdmin()!.storage.from(merchConfig.storageBucket()).download(path);
    if (error || !data) return null;
    return { bytes: new Uint8Array(await data.arrayBuffer()), mime: data.type };
  },
};

export const defaultStorage = (): StorageAdapter => (supabaseAdmin() ? supabaseStorage : memoryStorage);
