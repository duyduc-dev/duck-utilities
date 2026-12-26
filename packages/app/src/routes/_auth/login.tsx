import { createFileRoute, Link } from "@tanstack/react-router";
import { AuthCard } from "@/app/Auth/components/AuthCard";
import { GoogleSignIn } from "@/app/Auth/components/GoogleSignIn";
import { FormField } from "@/app/Auth/components/FormField";
import { useLogin } from "@/queries/auth/login";
import { loginSchema } from "@/app/Auth/service";
import { useAuthForm } from "@/app/Auth/hooks/useAuthForm";
import { SESSION_ENDED_KEY } from "@/lib/http";
import { SIGNED_OUT } from "@/utilities/errorText";
import { useT } from "@/i18n";
import { messageText } from "@/utilities/message";

export const Route = createFileRoute("/_auth/login")({
  component: LoginPage,
});

function LoginPage() {
  const search = Route.useSearch();
  const { t } = useT();
  const { field, onSubmit, pending, serverError } = useAuthForm(loginSchema, useLogin());
  const sessionEnded = !!sessionStorage.getItem(SESSION_ENDED_KEY);

  return (
    <AuthCard
      title={t("auth:login.title")}
      description={sessionEnded ? messageText(SIGNED_OUT, t) : t("auth:login.description")}
      submitLabel={t("auth:login.submit")}
      pending={pending}
      serverError={serverError}
      onSubmit={onSubmit}
      alternative={<GoogleSignIn />}
      footer={
        <>
          {t("auth:login.noAccount")}{" "}
          <Link to="/register" search={search} className="font-medium text-foreground underline">
            {t("auth:login.create")}
          </Link>
        </>
      }
    >
      <FormField
        {...field("email")}
        label={t("auth:fields.email")}
        type="email"
        autoComplete="email"
      />
      <FormField
        {...field("password")}
        label={t("auth:fields.password")}
        type="password"
        autoComplete="current-password"
      />
    </AuthCard>
  );
}
