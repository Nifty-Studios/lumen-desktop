import { ReaderStory, type ExpressOptions } from "@lumen/shared/express";
import pattern from "./traveller.bin?url";
import wasm from "./scene.wasm?url";
import { vertex, fragment } from "./shading";

interface Engine {
  memory: WebAssembly.Memory;
  buffer(): number;
  rig(): number;
  stationary(): number;
  animate(...params: number[]): number;
}
export function newspaper() {
  const page = document.createElement("canvas");
  page.width = 1024;
  page.height = 768;
  const pen = page.getContext("2d")!;
  pen.fillStyle = "#fff";
  pen.fillRect(0, 0, 512, 768);
  pen.fillStyle = "#302620";
  pen.textAlign = "center";
  pen.font = "bold 60px Georgia";
  pen.fillText("The Gazette", 256, 78);
  pen.font = "21px Georgia";
  pen.fillText("Evening edition    •    London    •    One penny", 256, 120);
  pen.fillRect(24, 133, 464, 6);
  pen.font = "bold 36px Georgia";
  pen.fillText("Across the Thames", 256, 184);
  pen.fillRect(24, 198, 464, 3);
  for (let col = 0; col < 3; col++) {
    for (let row = 0; row < 51; row++) {
      if (col < 2 && row < 17) continue;
      for (let k = 0; k < 5; k++)
        pen.fillRect(24 + col * 157 + k * 29, 216 + row * 10, 13 + ((row * 47 + k * 67 + col * 71) % 14), 5);
    }
  }
  pen.fillStyle = "#b1a79b";
  pen.fillRect(24, 215, 301, 155);
  for (let i = 0; i < 15; i++) {
    const h = 26 + ((i * 77) % 79);
    pen.fillStyle = "#433b37";
    pen.fillRect(24 + i * 20, 365 - h, 19, h);
    pen.fillStyle = "#dedede";
    for (let j = 1; j < h / 12; j++) pen.fillRect(31 + i * 20, 362 - j * 12, 6, 5);
  }
  pen.translate(512, 0);
  pen.fillStyle = "#faf7ec";
  pen.fillRect(0, 0, 512, 768);
  pen.fillStyle = "#302620";
  pen.font = "bold 40px Georgia";
  pen.fillText("The shipping news", 256, 70);
  pen.fillRect(24, 98, 464, 5);
  pen.fillRect(24, 413, 464, 5);
  for (let i = 0; i < 39; i++) {
    const y = i * 16 + 122;
    for (let j = 0; j < 2; j++) {
      if (i % 6 === 0) pen.fillRect(24 + j * 238, y, 161, 9);
      else for (let k = 0; k < 7; k++) pen.fillRect(24 + j * 238 + k * 32, y, 14 + ((i * 3 + j * 5 + k * 7) % 16), 5);
    }
  }
  return page;
}

export async function createScene(canvas: HTMLCanvasElement) {
  const [binary, model] = await Promise.all([wasm, pattern].map(async (url) => (await fetch(url)).arrayBuffer()));
  const { instance } = await WebAssembly.instantiate(binary, {
    env: { sinf: Math.sin, cosf: Math.cos, fmaxf: Math.max },
  });
  const engine = instance.exports as unknown as Engine;
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: true, powerPreference: "high-performance" });
  if (!gl) throw Error("WebGL 2 unavailable");
  const program = gl.createProgram()!;
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
      throw Error(gl.getShaderInfoLog(shader) ?? "Shader compilation failed");
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS))
    throw Error(gl.getProgramInfoLog(program) ?? "Shader link failed");
  gl.useProgram(program);
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, newspaper());
  gl.generateMipmap(gl.TEXTURE_2D);
  const stride = 36;
  const bytes = new Uint8Array(engine.memory.buffer, engine.buffer());
  function batch(dynamic: boolean) {
    const vao = gl!.createVertexArray();
    const buffer = gl!.createBuffer();
    gl!.bindVertexArray(vao);
    gl!.bindBuffer(gl!.ARRAY_BUFFER, buffer);
    for (let i = 0; i < 4; i++) {
      gl!.enableVertexAttribArray(i);
      gl!.vertexAttribPointer(
        i,
        [3, 3, 4, 2][i],
        i === 2 ? gl!.UNSIGNED_BYTE : gl!.FLOAT,
        i === 2,
        stride,
        [0, 12, 24, 28][i],
      );
    }
    const count = dynamic ? 0 : engine.stationary();
    if (count) gl!.bufferData(gl!.ARRAY_BUFFER, bytes, gl!.STATIC_DRAW, 0, count * stride);
    return {
      draw(n = count) {
        if (n * stride > bytes.length) throw Error("Scene exceeded the mesh budget");
        gl!.bindVertexArray(vao);
        if (dynamic) {
          gl!.bindBuffer(gl!.ARRAY_BUFFER, buffer);
          gl!.bufferData(gl!.ARRAY_BUFFER, bytes, gl!.STREAM_DRAW, 0, n * stride);
        }
        gl!.drawArrays(gl!.TRIANGLES, 0, n);
      },
      dispose() {
        gl!.deleteVertexArray(vao);
        gl!.deleteBuffer(buffer);
      },
    };
  }
  const fixed = batch(false),
    actors = batch(true);
  const loc = (s: string) => gl.getUniformLocation(program, s);
  const time = loc("time"),
    sun = loc("day"),
    fog = loc("clouds"),
    power = loc("lamp"),
    view = loc("camera"),
    frost = loc("snow");
  const rig = new Float32Array(engine.memory.buffer, engine.rig(), 120);
  const transform = loc("model"),
    dressed = loc("dressed");
  const matrix = new Float32Array(16);
  matrix[15] = 1;
  const data = new DataView(model);
  const atlas = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, atlas);
  gl.bufferData(gl.ARRAY_BUFFER, model, gl.STATIC_DRAW);
  const indices = gl.createBuffer();
  let cursor = 0;
  const sections = Array.from({ length: 7 }, () => {
    const verts = data.getUint32(cursor, true),
      count = data.getUint32(cursor + 4, true);
    cursor += 8;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.SHORT, false, 16, cursor);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.BYTE, true, 16, cursor + 6);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 16, cursor + 12);
    const at = cursor + verts * 16;
    cursor = (at + count * 2 + 3) & ~3;
    return { vao, at, count };
  });
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, model, gl.STATIC_DRAW);
  const slots = [0, 5, 1, 6, 2, 3, 4, 2, 3, 4];
  return {
    draw(
      t: number,
      pose: ReturnType<ReaderStory["pose"]>,
      look: Pick<ExpressOptions["look"], "daylight" | "snow" | "rain" | "storm" | "wind" | "clouds">,
      lit: boolean,
      x = 0,
      y = 0,
    ) {
      const clock = new Date();
      const { lap, reach, hat, mess, tilt, shake, cover, page, lips, edition } = pose;
      const n = engine.animate(
        t,
        lap,
        reach,
        hat,
        mess,
        tilt,
        shake,
        cover,
        page,
        lips,
        edition,
        look.wind ?? 0.4,
        +look.rain,
        +look.snow,
        clock.getHours() + clock.getMinutes() / 60,
      );
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0.14, 0.08, 0.075, 1);
      gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT);
      gl.uniform1f(time, t);
      gl.uniform1f(sun, look.daylight);
      gl.uniform1f(fog, look.storm ? 1 : (look.clouds ?? 0));
      gl.uniform1f(power, lit ? 0.955 + 0.024 * Math.sin(t * 4) : 0);
      gl.uniform1f(frost, +look.snow);
      gl.uniform2f(view, x, y);
      gl.uniform1i(dressed, 0);
      fixed.draw();
      actors.draw(n);
      gl.uniform1i(dressed, 1);
      for (let i = 0; i < slots.length; i++) {
        const section = sections[slots[i]];
        for (let j = 0; j < 12; j++) matrix[j + Math.floor(j / 3)] = rig[i * 12 + j];
        gl.uniformMatrix4fv(transform, false, matrix);
        gl.bindVertexArray(section.vao);
        gl.drawElements(gl.TRIANGLES, section.count, gl.UNSIGNED_SHORT, section.at);
      }
    },
    dispose() {
      for (const part of sections) gl.deleteVertexArray(part.vao);
      gl.deleteBuffer(atlas);
      gl.deleteBuffer(indices);
      fixed.dispose();
      actors.dispose();
      gl.deleteTexture(texture);
      gl.deleteProgram(program);
    },
  };
}
