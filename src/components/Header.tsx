import { useState, useEffect, useRef } from "react";
import { displayDate, localDate, greeting } from "../utils/formatters";
export function useLocalGreeting() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(id);
  }, []);
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const time = new Intl.DateTimeFormat("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZoneName: "short",
  }).format(now);
  return {
    title: greeting(now.getHours()),
    line:
      now.toLocaleDateString("en-GB", { weekday: "long" }) +
      " · " +
      displayDate(localDate(now)) +
      " · " +
      time,
    zone,
  };
}
export default function Header({ mode }: { mode: string }) {
  const [user, setUser] = useState(""),
    [message, setMessage] = useState(""),
    [google, setGoogle] = useState(false),
    [profile, setProfile] = useState(false),
    [reminder, setReminder] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    import("@netlify/identity")
      .then(async (id) => {
        await id.handleAuthCallback();
        const u = await id.getUser();
        setUser(u?.email ?? "");
      })
      .catch(() => {});
    try {
      setReminder(
        localStorage.getItem("dp-reminder") === "on" &&
          window.Notification?.permission === "granted",
      );
    } catch {}
  }, []);
  useEffect(() => {
    if (!reminder) return;
    let timer: ReturnType<typeof setTimeout>;
    function schedule() {
      const now = new Date(),
        target = new Date(now);
      target.setHours(9, 30, 0, 0);
      if (target <= now) target.setDate(target.getDate() + 1);
      timer = setTimeout(async () => {
        try {
          const reg = await navigator.serviceWorker?.getRegistration();
          if (reg)
            await reg.showNotification("MyDpYojana daily plan", {
              body: "Review today’s demand, buffers and approved orders.",
            });
          else new Notification("MyDpYojana daily plan");
        } catch {
          setMessage("This browser could not display the notification.");
        }
        schedule();
      }, target.getTime() - now.getTime());
    }
    schedule();
    return () => clearTimeout(timer);
  }, [reminder]);
  async function signIn() {
    dialog.current?.showModal();
    setMessage("Checking sign-in options…");
    try {
      const id = await import("@netlify/identity");
      const s = await id.getSettings();
      setGoogle(!!s.providers?.google);
      setMessage(
        s.providers?.google
          ? "Sign in with your connected workspace account."
          : "Google sign-in is disabled on this site. The planner is available in guest mode.",
      );
    } catch {
      setGoogle(false);
      setMessage(
        "Workspace sign-in needs Netlify Identity on this site. You can use all local planning features as a guest.",
      );
    }
  }
  async function toggleReminder() {
    try {
      if (reminder) {
        localStorage.removeItem("dp-reminder");
        setReminder(false);
        return;
      }
      if (
        !window.Notification ||
        (await Notification.requestPermission()) !== "granted"
      ) {
        setMessage("Allow browser notifications to enable the reminder.");
        return;
      }
      localStorage.setItem("dp-reminder", "on");
      setReminder(true);
    } catch {
      setMessage("Notifications are unavailable in this browser.");
    }
  }
  return (
    <header>
      <div className="header-inner flex items-center justify-between gap-2 min-h-[56px] px-3 sm:px-6">
        <div className="flex items-center gap-2 min-w-0 shrink">
          <img
            className="brand-icon"
            src="/favicon.svg"
            alt=""
            width="32"
            height="32"
          />
          <strong className="wordmark truncate text-base sm:text-lg font-bold tracking-tight">
            MyDpYojana.com
          </strong>
          <span className="workspace hidden sm:inline-flex">
            {mode} workspace
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            className="signin whitespace-nowrap h-9 px-3 text-xs sm:text-sm font-medium rounded-lg border"
            onClick={signIn}
          >
            {user ? "Account" : "Sign in"}
          </button>
          <button
            className="avatar w-9 h-9 rounded-full shrink-0"
            aria-label="Workspace profile"
            aria-expanded={profile}
            onClick={() => {
              setProfile(!profile);
              setMessage("");
            }}
          >
            AK
          </button>
        </div>
      </div>
      {profile && (
        <div className="profile">
          <strong>Workspace profile</strong>
          <p>
            {user || "Guest planner"} · {mode} session
          </p>
          <button onClick={toggleReminder}>
            {reminder ? "Disable" : "Enable"} 9:30 AM reminder
          </button>
          <small>Local time, while the app is open.</small>
          <small role="status">{message}</small>
          <button onClick={() => setProfile(false)}>Close</button>
        </div>
      )}
      <dialog ref={dialog}>
        <h2>Planner account</h2>
        <p>{user || message}</p>
        {user ? (
          <button
            onClick={async () => {
              try {
                await (await import("@netlify/identity")).logout();
                setUser("");
                dialog.current?.close();
              } catch {
                setMessage("Could not sign out. Try again.");
              }
            }}
          >
            Sign out
          </button>
        ) : (
          google && (
            <button
              onClick={async () => {
                (await import("@netlify/identity")).oauthLogin("google");
              }}
            >
              Continue with Google
            </button>
          )
        )}
        <button onClick={() => dialog.current?.close()}>
          Return to planner
        </button>
      </dialog>
    </header>
  );
}
