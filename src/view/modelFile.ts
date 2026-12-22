import { BufferGeometry, Float32BufferAttribute, Uint32BufferAttribute } from "three";

/**
 * Compact binary format of the baked cockpit: a JSON header followed by
 * quantised vertex data. Written by `npm run bake`, read at start-up.
 */
export interface ModelPart {
  surface: BufferGeometry;
  edges: BufferGeometry;
  glow: BufferGeometry | null;
}

export type Model = Record<string, ModelPart>;

interface AttributeInfo {
  name: string;
  itemSize: number;
  count: number;
  min: number;
  max: number;
  offset: number;
}

interface GeometryInfo {
  attributes: AttributeInfo[];
  index: { count: number; offset: number } | null;
}

type Header = Record<string, Record<keyof ModelPart, GeometryInfo | null>>;

const KINDS = ["surface", "edges", "glow"] as const;
const STEPS = 65535;

export function encodeModel(model: Model): Uint8Array {
  const chunks: Uint8Array[] = [];
  let size = 0;
  const push = (data: Uint16Array | Uint32Array): number => {
    const offset = size;
    chunks.push(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
    size += data.byteLength;
    if (size % 4 !== 0) {
      chunks.push(new Uint8Array(4 - (size % 4)));
      size += 4 - (size % 4);
    }
    return offset;
  };

  const encode = (g: BufferGeometry | null): GeometryInfo | null => {
    if (!g) return null;
    const attributes = Object.entries(g.attributes).map(([name, attribute]) => {
      const values = attribute.array;
      let min = Infinity;
      let max = -Infinity;
      for (const v of values) {
        min = Math.min(min, v);
        max = Math.max(max, v);
      }
      const range = max - min || 1;
      const quantised = Uint16Array.from(values, (v) => Math.round(((v - min) / range) * STEPS));
      const { itemSize, count } = attribute;
      return { name, itemSize, count, min, max: min + range, offset: push(quantised) };
    });
    const index = g.index && {
      count: g.index.count,
      offset: push(Uint32Array.from(g.index.array)),
    };
    return { attributes, index };
  };

  const header: Header = {};
  for (const [name, part] of Object.entries(model)) {
    header[name] = {
      surface: encode(part.surface),
      edges: encode(part.edges),
      glow: encode(part.glow),
    };
  }

  let json = JSON.stringify(header);
  json += " ".repeat((4 - (json.length % 4)) % 4);
  const out = new Uint8Array(4 + json.length + size);
  new DataView(out.buffer).setUint32(0, json.length, true);
  out.set(new TextEncoder().encode(json), 4);
  let at = 4 + json.length;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.length;
  }
  return out;
}

export function decodeModel(buffer: ArrayBuffer): Model {
  const length = new DataView(buffer).getUint32(0, true);
  const header: Header = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, length)));
  const start = 4 + length;

  const decode = (info: GeometryInfo): BufferGeometry => {
    const g = new BufferGeometry();
    for (const { name, itemSize, count, min, max, offset } of info.attributes) {
      const raw = new Uint16Array(buffer, start + offset, count * itemSize);
      const scale = (max - min) / STEPS;
      g.setAttribute(
        name,
        new Float32BufferAttribute(Float32Array.from(raw, (v) => min + v * scale), itemSize),
      );
    }
    if (info.index) {
      const raw = new Uint32Array(buffer, start + info.index.offset, info.index.count);
      g.setIndex(new Uint32BufferAttribute(raw, 1));
    }
    return g;
  };

  const model: Model = {};
  for (const [name, part] of Object.entries(header)) {
    const [surface, edges, glow] = KINDS.map((kind) => (part[kind] ? decode(part[kind]) : null));
    model[name] = { surface: surface!, edges: edges!, glow };
  }
  return model;
}
