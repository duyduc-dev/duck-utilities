import { useEffect, useRef, useState } from "react";
import { GoogleLogin, GoogleOAuthProvider } from "@react-oauth/google";
import { googleMessageFor } from "@/app/Auth/service";
import { useTheme } from "@/hooks/useTheme";
import { useGoogleLogin } from "@/queries/auth/google";

const MIN_WIDTH = 200;
const MAX_WIDTH = 400;

/** Google's "Continue with Google" button; hidden when no client id is configured. */
export function GoogleSignIn() {
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
  const { isDark } = useTheme();
  const login = useGoogleLogin();
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(MAX_WIDTH);
  const [scriptFailed, setScriptFailed] = useState(false);
  const [rejected, setRejected] = useState(false);

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const measure = () =>
      setWidth(Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, Math.round(element.clientWidth))));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [clientId]);

  if (!clientId) return null;

  const message = scriptFailed
    ? "Google sign-in could not be loaded. Reload the page to try again."
    : rejected
      ? "Google sign-in did not finish. Try again."
      : login.error
        ? googleMessageFor(login.error)
        : "";

  return (
    <GoogleOAuthProvider
      clientId={clientId}
      onScriptLoadError={() => setScriptFailed(true)}
      onScriptLoadSuccess={() => setScriptFailed(false)}
    >
      <div className="flex flex-col gap-3">
        {message ? (
          <div
            role="alert"
            className="rounded-lg border border-destructive px-2.5 py-2 text-destructive"
          >
            {message}
          </div>
        ) : null}
        <div
          ref={box}
          aria-busy={login.isPending}
          className={`relative flex min-h-10 justify-center ${
            login.isPending ? "pointer-events-none opacity-50" : ""
          }`}
        >
          <GoogleLogin
            // Redrawn when the theme or width changes.
            key={`${isDark}-${width}`}
            theme={isDark ? "filled_black" : "outline"}
            size="large"
            text="continue_with"
            shape="rectangular"
            logo_alignment="center"
            width={width}
            onSuccess={({ credential }) => {
              setRejected(false);
              if (!credential) return setRejected(true);
              login.reset();
              login.mutate(credential);
            }}
            onError={() => setRejected(true)}
          />
          {login.isPending ? (
            <span role="status" className="absolute inset-0 flex items-center justify-center">
              Signing in…
            </span>
          ) : null}
        </div>
      </div>
    </GoogleOAuthProvider>
  );
}
