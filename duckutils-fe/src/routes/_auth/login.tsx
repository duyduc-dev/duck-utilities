import { createFileRoute, Link } from '@tanstack/react-router'
import { AuthCard } from '@/features/auth/auth-card'
import { FormField } from '@/features/auth/form-field'
import { useLogin } from '@/features/auth/queries'
import { loginSchema } from '@/features/auth/schemas'
import { useAuthForm } from '@/features/auth/use-auth-form'

export const Route = createFileRoute('/_auth/login')({
  component: LoginPage,
})

function LoginPage() {
  const search = Route.useSearch()
  const { field, onSubmit, pending, serverError } = useAuthForm(loginSchema, useLogin())

  return (
    <AuthCard
      title="Sign in"
      description="Use your DuckUtils account"
      submitLabel="Sign in"
      pending={pending}
      serverError={serverError}
      onSubmit={onSubmit}
      footer={
        <>
          No account?{' '}
          <Link to="/register" search={search} className="font-medium text-foreground underline">
            Create one
          </Link>
        </>
      }
    >
      <FormField {...field('email')} label="Email" type="email" autoComplete="email" />
      <FormField
        {...field('password')}
        label="Password"
        type="password"
        autoComplete="current-password"
      />
    </AuthCard>
  )
}
