import { useState } from "react";
import { GoogleOAuthProvider } from "@react-oauth/google";
import { googleMessageFor } from "@/app/Auth/service";
import { useGoogleLogin } from "@/queries/auth/google";
import { useT } from "@/i18n";
import { messageText } from "@/utilities/message";
import { GoogleButton } from "./GoogleButton";

/** "Continue with Google"; hidden when no client id is configured. */
export function GoogleSignIn() {
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
  const login = useGoogleLogin();
  const { t } = useT();
  const [scriptFailed, setScriptFailed] = useState(false);
  const [rejected, setRejected] = useState(false);

  if (!clientId) return null;

  const message = scriptFailed
    ? "auth:errors.googleScript"
    : rejected
      ? "auth:errors.googleUnfinished"
      : login.error
        ? googleMessageFor(login.error)
        : "";

  const handleToken = (accessToken: string) => {
    setRejected(false);
    login.reset();
    login.mutate(accessToken);
  };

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
            {messageText(message, t)}
          </div>
        ) : null}
        <GoogleButton
          pending={login.isPending}
          onToken={handleToken}
          onFail={() => setRejected(true)}
        />
      </div>
    </GoogleOAuthProvider>
  );
}
