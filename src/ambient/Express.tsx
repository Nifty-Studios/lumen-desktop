import { useEffect, useRef } from "react";
import { board, frame, hair, type ExpressOptions, type ExpressRenderer } from "@lumen/shared/express";
import cabin from "@lumen/shared/express/cabin.png";
import portrait from "@lumen/shared/express/reader.png";
import { sceneLook } from "@lumen/shared/scenes";
import { useAmbient } from "./AmbientProvider";
import { isTyping } from "./quiet";
import "./Express.css";

const touch = "lumen:express-hair";
const preview3d = new URLSearchParams(location.search).has("express3d");

export function Express() {
  const { sky, theme, settings, celebration } = useAmbient();
  const ref = useRef<HTMLCanvasElement>(null);
  const viewport = useRef<HTMLCanvasElement>(null);
  const stage = useRef<ReturnType<typeof board> | null>(null);
  const options: ExpressOptions = {
    look: sceneLook(sky, theme, settings.motion === "full", { celebration: celebration?.celebration.id ?? null }),
    motion: settings.motion,
    paused: isTyping,
    cadence: () => 1000 / (settings.typingMotion === "pause" ? 15 : 30),
  };
  useEffect(() => {
    const target = viewport.current;
    let closed = false;
    let scene: Awaited<ReturnType<typeof import("./express3d/render").createScene>> | undefined;
    let current = options;
    const fallback = () => {
      if (target) target.hidden = true;
      scene?.dispose();
      scene = undefined;
    };
    const render: ExpressRenderer = (t, pose, look, lit) => {
      if (!scene || !target) return false;
      try {
        scene.draw(t, pose, look, lit);
        target.hidden = false;
        return true;
      } catch {
        fallback();
        return false;
      }
    };
    const ride = board(ref.current!, cabin, portrait, options, target ? render : undefined);
    const lost = () => {
      fallback();
      if (!closed) ride.update(current);
    };
    if (target) {
      target.addEventListener("webglcontextlost", lost);
      void import("./express3d/render")
        .then(async ({ createScene }) => {
          if (closed) return;
          const ready = await createScene(target);
          if (closed) return ready.dispose();
          scene = ready;
          ride.update(current);
        })
        .catch(() => {
          if (!closed) fallback();
        });
    }
    stage.current = {
      ...ride,
      update(next) {
        current = next;
        ride.update(next);
      },
    };
    window.addEventListener(touch, ride.touch);
    return () => {
      closed = true;
      target?.removeEventListener("webglcontextlost", lost);
      fallback();
      window.removeEventListener(touch, ride.touch);
      ride.leave();
      stage.current = null;
    };
    // Keep the playhead and any story in progress when weather or light changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => stage.current?.update(options), [options]);
  return (
    <div className="express" style={{ backgroundImage: `url(${cabin})` }}>
      <canvas ref={ref} />
      {preview3d && <canvas ref={viewport} hidden width={frame.width} height={frame.height} />}
    </div>
  );
}

// The sky cannot receive clicks. Only this patch of the reserved page
// margin gets input, so the user can select text and open menus as usual.
export function ExpressControls({ switchLamp }: { switchLamp: (el: HTMLElement) => void }) {
  const { settings } = useAmbient();
  return (
    <div className="express-controls">
      <button
        type="button"
        data-poke="light"
        aria-label="Switch the carriage lamp"
        title="Switch the lamp"
        style={{ left: "81.5%", top: "15%", width: "6%", height: "10%" }}
        onClick={(e) => switchLamp(e.currentTarget)}
      />
      {settings.motion === "full" && (
        <button
          type="button"
          className="express-hair"
          aria-label="Ruffle the traveller’s hair"
          title="Ruffle her curls"
          style={{
            left: ((hair.left - frame.left) / frame.width) * 100 + "%",
            top: (hair.top / frame.height) * 100 + "%",
            width: (hair.width / frame.width) * 100 + "%",
            height: (hair.height / frame.height) * 100 + "%",
          }}
          onClick={() => window.dispatchEvent(new Event(touch))}
        />
      )}
    </div>
  );
}

export function ExpressPreview() {
  return <img className="h-full w-full object-cover" src={portrait} alt="" />;
}
