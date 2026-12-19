import { useEffect, useRef } from "react";
import { board, frame, hair, type ExpressOptions } from "@lumen/shared/express";
import cabin from "@lumen/shared/express/cabin.png";
import portrait from "@lumen/shared/express/reader.png";
import { sceneLook } from "@lumen/shared/scenes";
import { useAmbient } from "./AmbientProvider";
import { isTyping } from "./quiet";
import "./Express.css";

const touch = "lumen:express-hair";

export function Express() {
  const { sky, theme, settings, celebration } = useAmbient();
  const ref = useRef<HTMLCanvasElement>(null);
  const stage = useRef<ReturnType<typeof board> | null>(null);
  const options: ExpressOptions = {
    look: sceneLook(sky, theme, settings.motion === "full", { celebration: celebration?.celebration.id ?? null }),
    motion: settings.motion,
    paused: isTyping,
    cadence: () => (1000 / (settings.typingMotion === "pause" ? 15 : 30)),
  };
  useEffect(() => {
    const ride = board(ref.current!, cabin, portrait, options);
    stage.current = ride;
    window.addEventListener(touch, ride.touch);
    return () => {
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
