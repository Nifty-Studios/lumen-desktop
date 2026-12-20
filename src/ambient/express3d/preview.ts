import { createScene, newspaper } from "./render";
import { ReaderStory } from "@lumen/shared/express";
const canvas = document.querySelector("canvas")!;
const output = document.querySelector("output")!;
const weather = document.querySelector("select")!;
const button = (id: string) => document.getElementById(id)!;
async function preview() {
  const scene = await createScene(canvas);
  const story = new ReaderStory();
  let t = 0.25,
    lit = true,
    playing = true,
    x = 0,
    y = 0,
    touchX = 0,
    touchY = 0,
    sx = 0,
    sy = 0,
    last = 0,
    start = 0,
    frames = 0;
  function paint() {
    const w = weather.value;
    scene.draw(
      t,
      story.pose(t),
      {
        daylight: w === "Night" ? 0.025 : w === "Rain" ? 0.54 : 0.93,
        clouds: w === "Rain" ? 0.85 : 0.16,
        wind: 0.6,
        rain: w === "Rain",
        snow: w === "Snow",
        storm: false,
      },
      lit,
      x,
      y,
    );
  }
  if (location.hash.startsWith("#proof")) {
    const proofs = [];
    for (const [f, index] of [
      [0.25, 0],
      [6.34, 1],
      [9.71, 2],
      [12, 3],
    ]) {
      t = f;
      weather.selectedIndex = index;
      if (index === 2) for (const at of [7.7, 8.1, 8.5]) story.touch(at);
      paint();
      proofs.push(canvas.toDataURL());
    }
    proofs.push(newspaper().toDataURL());
    const floral = document.createElement("canvas");
    floral.width = 512;
    floral.height = 512;
    const ctx = floral.getContext("2d")!;
    ctx.fillStyle = "#f7e5cc";
    ctx.fillRect(0, 0, 512, 512);
    for (let j = 0; j < 4; j++)
      for (let i = 0; i < 4; i++) {
        ctx.save();
        ctx.translate(35 + 128 * i + (j % 2) * 55, 64 + 128 * j);
        ctx.rotate(2 * i + 2.5 * j);
        for (let k = 0; k < 2; k++) {
          ctx.fillStyle = "#576336";
          ctx.beginPath();
          ctx.ellipse(18, 16, 12, 5, 0.6, 0, 6.29);
          ctx.fill();
          ctx.rotate(Math.PI);
        }
        for (let k = 0; k < 5; k++) {
          ctx.fillStyle = k % 2 ? "#b55a42" : "#913a29";
          ctx.beginPath();
          ctx.ellipse(9, 0, 10, 6, 0, 0, 6.29);
          ctx.fill();
          ctx.rotate(Math.PI * 0.4);
        }
        ctx.fillStyle = "#cc9547";
        ctx.beginPath();
        ctx.arc(0, 0, 5, 0, 6.29);
        ctx.fill();
        ctx.restore();
      }
    proofs.push(floral.toDataURL());
    document.body.textContent = proofs.join("|");
    return;
  }
  button("lamp").onclick = () => {
    lit = !lit;
    paint();
  };
  button("pause").onclick = () => {
    playing = !playing;
    button("pause").textContent = playing ? "Pause" : "Play";
    last = 0;
  };
  button("ruffle").onclick = () => story.touch(t);
  weather.onchange = paint;
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId);
    touchX = e.clientX;
    touchY = e.clientY;
    sx = x;
    sy = y;
  };
  canvas.onpointermove = (e) => {
    if (!canvas.hasPointerCapture(e.pointerId)) return;
    x = Math.max(-235, Math.min(235, sx + e.clientX - touchX));
    y = Math.max(-120, Math.min(120, sy + e.clientY - touchY));
    paint();
  };
  canvas.onpointerup = (e) => {
    const r = canvas.getBoundingClientRect(),
      scale = Math.min(r.width / 1262, r.height / 941);
    const u = (e.clientX - r.left - r.width / 2) / scale + 631,
      v = (e.clientY - r.top - r.height / 2) / scale + 470;
    if (Math.hypot(e.clientX - touchX, e.clientY - touchY) < 6 && u > 883 && u < 1180 && v > 235 && v < 480)
      story.touch(t);
  };
  let due = 0;
  function tick(now: number) {
    if (playing && !document.hidden && now >= due - 0.6) {
      if (last) t += Math.min(0.12, (now - last) / 1000);
      if (t - story.touched > 5.6) story.taps = 0;
      paint();
      last = now;
      frames++;
      if (now - start > 2000) {
        output.textContent = ((frames * 1000) / (now - start)).toFixed(1) + " fps";
        frames = 0;
        start = now;
      }
      due = Math.max(due + 1000 / 30, now + 4);
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}
preview().catch((err) => {
  document.body.textContent = String(err);
});
