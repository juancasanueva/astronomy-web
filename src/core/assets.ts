import {
  Data3DTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RedFormat, RepeatWrapping, RGBAFormat, Texture,
  TextureLoader, UnsignedByteType,
} from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const url = (path: string) => `${import.meta.env.BASE_URL}${path}`;
const cache = new Map<string, Promise<unknown>>();
const textures = new TextureLoader();
const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

function once<T>(key: string, make: () => Promise<T>): Promise<T> {
  if (!cache.has(key)) {
    const made = make();
    cache.set(key, made);
    // whatever failed may be asked for again
    made.catch(() => cache.delete(key));
  }
  return cache.get(key) as Promise<T>;
}

/** Textures are read as raw numbers: every shader here decodes its own encoding. */
export function texture(name: string, opts: { mip?: boolean; repeat?: boolean; aniso?: number } = {}): Promise<Texture> {
  return once(`tex/${name}`, async () => {
    const t = await textures.loadAsync(url(`tex/${name}`));
    t.colorSpace = NoColorSpace;
    t.generateMipmaps = opts.mip ?? true;
    t.minFilter = t.generateMipmaps ? LinearMipmapLinearFilter : LinearFilter;
    if (opts.repeat) t.wrapS = RepeatWrapping;
    t.anisotropy = opts.aniso ?? 4;
    return t;
  });
}

export const binary = (name: string) =>
  once(`data/${name}`, async () => {
    const r = await fetch(url(`data/${name}`));
    if (!r.ok) throw new Error(`${name}: ${r.status}`);
    return r.arrayBuffer();
  });

export const model = (name: string): Promise<GLTF> => once(`models/${name}`, () => gltf.loadAsync(url(`models/${name}`)));

export const noise = () =>
  once('noise', async () => {
    const t = new Data3DTexture(new Uint8Array(await binary('noise32.bin')), 32, 32, 32);
    t.format = RedFormat;
    t.type = UnsignedByteType;
    t.minFilter = t.magFilter = LinearFilter;
    t.wrapS = t.wrapT = t.wrapR = RepeatWrapping;
    t.unpackAlignment = 1;
    t.needsUpdate = true;
    return t;
  });

/** Reads the slices of an image atlas back into one block of RGBA bytes. */
export async function slices(name: string, w: number, h: number, d: number, cols: number) {
  const img = await textures.loadAsync(url(`tex/${name}`));
  const el = img.image as HTMLImageElement;
  const canvas = document.createElement('canvas');
  canvas.width = el.naturalWidth;
  canvas.height = el.naturalHeight;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(el, 0, 0);
  const out = new Uint8Array(w * h * d * 4);
  for (let i = 0; i < d; i++) {
    out.set(ctx.getImageData((i % cols) * w, Math.floor(i / cols) * h, w, h).data, i * w * h * 4);
  }
  img.dispose();
  return out;
}

/** The same atlas as a 3D texture. */
export const volume = (name: string, w: number, h: number, d: number, cols: number) =>
  once(`vol/${name}`, async () => {
    const t = new Data3DTexture(await slices(name, w, h, d, cols), w, h, d);
    t.format = RGBAFormat;
    t.minFilter = t.magFilter = LinearFilter;
    t.needsUpdate = true;
    return t;
  });
