import { useGoogleLogin as useGooglePopup, useGoogleOAuth } from "@react-oauth/google";
import googleLogo from "@/assets/google.svg";
import { Button } from "@duckutils/ui-kit/components/Button";
import { useT } from "@/i18n";

interface GoogleButtonProps {
  /** A sign-in is being sent to the server. */
  pending: boolean;
  onToken: (accessToken: string) => void;
  /** Google's window could not open, or answered with an error. */
  onFail: () => void;
}

/** The app's own button for Google sign-in: Google only provides the window it opens. */
export function GoogleButton({ pending, onToken, onFail }: GoogleButtonProps) {
  const { scriptLoadedSuccessfully } = useGoogleOAuth();
  const { t } = useT();
  const openGoogle = useGooglePopup({
    onSuccess: ({ access_token: accessToken }) => onToken(accessToken),
    onError: onFail,
    onNonOAuthError: ({ type }) => {
      // closing the window is a choice, not a failure
      if (type !== "popup_closed") onFail();
    },
  });

  return (
    <Button
      variant="secondary"
      size="lg"
      className="w-full"
      disabled={!scriptLoadedSuccessfully || pending}
      onClick={() => openGoogle()}
    >
      <img src={googleLogo} alt="" className="size-4" />
      {pending ? t("auth:google.signingIn") : t("auth:google.continue")}
    </Button>
  );
}
