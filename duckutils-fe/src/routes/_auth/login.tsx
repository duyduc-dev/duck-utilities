import { createFileRoute, Link } from "@tanstack/react-router";
import { AuthCard } from "@/app/Auth/components/AuthCard";
import { GoogleSignIn } from "@/app/Auth/components/GoogleSignIn";
import { FormField } from "@/app/Auth/components/FormField";
import { useLogin } from "@/queries/auth/login";
import { loginSchema } from "@/app/Auth/service";
import { useAuthForm } from "@/app/Auth/useAuthForm";
import { SESSION_ENDED_KEY } from "@/lib/http";
import { SIGNED_OUT } from "@/utilities/errorText";

export const Route = createFileRoute("/_auth/login")({
  component: LoginPage,
});

function LoginPage() {
  const search = Route.useSearch();
  const { field, onSubmit, pending, serverError } = useAuthForm(loginSchema, useLogin());
  const sessionEnded = !!sessionStorage.getItem(SESSION_ENDED_KEY);

  return (
    <AuthCard
      title="Sign in"
      description={sessionEnded ? SIGNED_OUT : "Use your DuckUtils account"}
      submitLabel="Sign in"
      pending={pending}
      serverError={serverError}
      onSubmit={onSubmit}
      alternative={<GoogleSignIn />}
      footer={
        <>
          No account?{" "}
          <Link to="/register" search={search} className="font-medium text-foreground underline">
            Create one
          </Link>
        </>
      }
    >
      <FormField {...field("email")} label="Email" type="email" autoComplete="email" />
      <FormField
        {...field("password")}
        label="Password"
        type="password"
        autoComplete="current-password"
      />
    </AuthCard>
  );
}
