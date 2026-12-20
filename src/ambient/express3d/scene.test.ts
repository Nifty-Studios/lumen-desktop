import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const read = (name: string) => readFileSync(new URL(name, import.meta.url));
it("reads all seven Blender sections without a missing vertex", () => {
  const bytes = read("traveller.bin");
  let at = 0;
  for (let i = 0; i < 7; i++) {
    const verts = bytes.readUInt32LE(at);
    const count = bytes.readUInt32LE(at + 4);
    at += 8 + verts * 16;
    expect(count % 3).toBe(0);
    let max = 0;
    for (let j = 0; j < count; j++, at += 2) max = Math.max(max, bytes.readUInt16LE(at));
    expect(max).toBe(verts - 1);
    at = (at + 3) & ~3;
  }
  expect(at).toBe(bytes.length);
});

it("keeps the wrists connected through the page turn, cover and hat adjustment", () => {
  const module = new WebAssembly.Module(Uint8Array.from(read("scene.wasm")));
  const { animate, rig, stationary, memory } = new WebAssembly.Instance(module, {
    env: { sinf: Math.sin, cosf: Math.cos, fmaxf: Math.max },
  }).exports as unknown as {
    animate: (...args: number[]) => number;
    rig: () => number;
    stationary: () => number;
    memory: WebAssembly.Memory;
  };
  const bones = new Float32Array(memory.buffer, rig(), 120);
  expect(stationary()).toBeGreaterThan(0);
  for (let i = 0; i <= 40; i++) {
    const u = i / 40;
    const reach = Math.min(1, 2 * u);
    const count = animate(
      i,
      reach,
      reach,
      Math.max(0, u * 4 - 3),
      1 - u,
      u,
      Math.sin(6 * u),
      Math.sin(Math.PI * u),
      u,
      0,
      1,
      0.6,
      +(i % 2 === 0),
      i % 2,
      12,
    );
    expect(count).toBeGreaterThan(0);
    expect(bones.every(Number.isFinite)).toBe(true);
    for (const slot of [4, 5, 7, 8])
      for (let axis = 0; axis < 3; axis++) {
        const start = 12 * slot + axis;
        expect(bones[start + 9] + bones[start + 3] * 145).toBeCloseTo(bones[start + 21], 2);
      }
  }
});
