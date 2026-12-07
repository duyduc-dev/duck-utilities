import { createFileRoute, Link } from '@tanstack/react-router'
import { AuthCard } from '@/features/auth/auth-card'
import { FormField } from '@/features/auth/form-field'
import { useRegister } from '@/features/auth/queries'
import { registerSchema } from '@/features/auth/schemas'
import { useAuthForm } from '@/features/auth/use-auth-form'

export const Route = createFileRoute('/_auth/register')({
  component: RegisterPage,
})

function RegisterPage() {
  const search = Route.useSearch()
  const { field, onSubmit, pending, serverError } = useAuthForm(registerSchema, useRegister())

  return (
    <AuthCard
      title="Create account"
      description="Names are optional"
      submitLabel="Create account"
      pending={pending}
      serverError={serverError}
      onSubmit={onSubmit}
      footer={
        <>
          Have an account?{' '}
          <Link to="/login" search={search} className="font-medium text-foreground underline">
            Sign in
          </Link>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <FormField {...field('firstName')} label="First name" autoComplete="given-name" />
        <FormField {...field('lastName')} label="Last name" autoComplete="family-name" />
      </div>
      <FormField {...field('email')} label="Email" type="email" autoComplete="email" />
      <FormField
        {...field('password')}
        label="Password"
        type="password"
        autoComplete="new-password"
        hint="8 to 128 characters"
      />
    </AuthCard>
  )
}
