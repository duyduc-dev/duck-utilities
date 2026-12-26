import { createFileRoute, Link } from "@tanstack/react-router";
import { AuthCard } from "@/app/Auth/components/AuthCard";
import { GoogleSignIn } from "@/app/Auth/components/GoogleSignIn";
import { FormField } from "@/app/Auth/components/FormField";
import { useRegister } from "@/queries/auth/register";
import { registerSchema } from "@/app/Auth/service";
import { useAuthForm } from "@/app/Auth/hooks/useAuthForm";
import { useT } from "@/i18n";

export const Route = createFileRoute("/_auth/register")({
  component: RegisterPage,
});

function RegisterPage() {
  const search = Route.useSearch();
  const { t } = useT();
  const { field, onSubmit, pending, serverError } = useAuthForm(registerSchema, useRegister());

  return (
    <AuthCard
      title={t("auth:register.title")}
      description={t("auth:register.description")}
      submitLabel={t("auth:register.submit")}
      pending={pending}
      serverError={serverError}
      onSubmit={onSubmit}
      alternative={<GoogleSignIn />}
      footer={
        <>
          {t("auth:register.haveAccount")}{" "}
          <Link to="/login" search={search} className="font-medium text-foreground underline">
            {t("auth:register.signIn")}
          </Link>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <FormField
          {...field("firstName")}
          label={t("auth:fields.firstName")}
          autoComplete="given-name"
        />
        <FormField
          {...field("lastName")}
          label={t("auth:fields.lastName")}
          autoComplete="family-name"
        />
      </div>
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
        autoComplete="new-password"
        hint={t("auth:fields.passwordHint")}
      />
    </AuthCard>
  );
}
