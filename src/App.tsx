import { useEffect, useState, type ReactNode } from "react";
import { LEGACY_MODES, type Modes } from "@lumen/shared/client";
import { finishBoot, lumen } from "./db/client";
import { account, pageTree, getSpace } from "./data/workspace";
import { useModes } from "./data/hooks";
import { AmbientProvider } from "./ambient/AmbientProvider";
import { Sky } from "./ambient/Sky";
import { SceneOverhead, SceneRoot, SceneWeather } from "./ambient/Scene";
import { AuthScreen } from "./components/Auth";
import { LoadingMark, WelcomeVideo } from "./components/Intro";
import { ModePicker } from "./components/onboarding/ModePicker";
import { TitleBar } from "./components/TitleBar";
import { ToastProvider } from "./components/ui";
import { Shell } from "./shell/Shell";
import { session } from "./shell/session";
import { updates } from "./lib/updates";
import { warmSpellchecker } from "./lib/spell";

type Boot = { state: "loading" } | { state: "error"; message: string } | { state: "auth" } | { state: "ready" };

export default function App() {
  return (
    <>
      <Screens />
      {import.meta.env.MODE !== "web" && <TitleBar />}
    </>
  );
}

function Screens() {
  const [boot, setBoot] = useState<Boot>({ state: "loading" });
  const [welcome, setWelcome] = useState(false);

  useEffect(() => {
    lumen.start().then(
      ({ needsAuth }) => {
        // First launch on this device: the welcome animation plays before sign-in.
        if (needsAuth && !lumen.getSettings().welcomed) setWelcome(true);
        setBoot({ state: needsAuth ? "auth" : "ready" });
      },
      (e) => setBoot({ state: "error", message: String(e) }),
    );
  }, []);

  // Background sync once started: on an interval, after edits, and when the window regains
  // focus; plus a live socket while signed in, so other devices' edits arrive at once and
  // notifications pop up even while Lumen is minimized or behind other windows.
  useEffect(() => {
    const sync = lumen.sync;
    if (boot.state !== "ready" || !sync) return;
    const stop = sync.start();
    let closeLive: (() => void) | undefined;
    const updateLive = () => {
      const want = !!account.current;
      if (want && !closeLive) closeLive = sync.live();
      if (!want && closeLive) {
        closeLive();
        closeLive = undefined;
      }
    };
    updateLive();
    const onFocus = () => void sync.sync().catch(() => {});
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", updateLive);
    const offAccount = account.onChange(updateLive);
    return () => {
      stop();
      closeLive?.();
      offAccount();
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", updateLive);
    };
  }, [boot.state]);

  useEffect(() => (boot.state === "ready" ? updates.start() : undefined), [boot.state]);

  // Once the first screen has had a moment to load: save what it read as the next launch's
  // prefetch plan, and have Rust parse the spelling dictionary before a word needs checking.
  useEffect(() => {
    if (boot.state === "loading" || boot.state === "error") return;
    const t = window.setTimeout(() => {
      finishBoot();
      if (boot.state === "ready") warmSpellchecker();
    }, 2500);
    return () => window.clearTimeout(t);
  }, [boot.state]);

  if (boot.state === "loading") return <LoadingMark />;
  if (welcome)
    return (
      <WelcomeVideo
        onDone={() => {
          setWelcome(false);
          void lumen.updateSettings({ welcomed: true });
        }}
      />
    );
  if (boot.state === "error")
    return <pre className="p-6 text-sm whitespace-pre-wrap text-red-500">Lumen could not start: {boot.message}</pre>;
  return (
    <AmbientProvider>
      <ToastProvider>
        <Sky />
        <SceneRoot />
        <SceneOverhead />
        <SceneWeather />
        {boot.state === "auth" ? (
          <AuthScreen
            onDone={() => setBoot({ state: "ready" })}
            onLater={async () => {
              await lumen.continueSignedOut();
              setBoot({ state: "ready" });
            }}
          />
        ) : (
          <AskModes>
            <Shell />
          </AskModes>
        )}
      </ToastProvider>
    </AmbientProvider>
  );
}

/**
 * Asks "What do you need Lumen for?" once per account before the shell opens. A signed-in
 * device first checks the account (another device may have answered already). People who used
 * Lumen before 2.0 get notes and tasks ticked, so nothing they had disappears.
 */
function AskModes({ children }: { children: ReactNode }) {
  const modes = useModes();
  const [ask, setAsk] = useState<{ initial: Modes; returning: boolean } | null>(null);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    if (modes) return;
    let live = true;
    void (async () => {
      if (account.current) await Promise.race([lumen.profile.sync(), new Promise((r) => setTimeout(r, 4000))]);
      if (!live || lumen.profile.modes()) return;
      const space = await getSpace();
      const pages = space ? (await pageTree(space)).length : 0;
      // More than the welcome page: someone who used Lumen before 2.0.
      const returning = pages > 1;
      setAsk({ initial: returning ? LEGACY_MODES : { tasks: false, notes: false, writing: false, documents: false, reading: false }, returning });
      setChecked(true);
    })();
    return () => {
      live = false;
    };
  }, [modes]);

  if (modes) return <>{children}</>;
  if (!checked || !ask) return null;
  return (
    <ModePicker
      initial={ask.initial}
      returning={ask.returning}
      onDone={(m) => {
        session.askedModes = true;
        return lumen.profile.setModes(m);
      }}
    />
  );
}
