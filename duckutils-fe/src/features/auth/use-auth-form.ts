import { useState, type FormEvent } from 'react'
import type { UseMutationResult } from '@tanstack/react-query'
import { z } from 'zod'
import { ApiError } from '@/lib/api/api-error'

function serverMessageFor(error: unknown): string {
  if (!(error instanceof ApiError)) return 'Something went wrong. Try again.'
  if (error.code === '401001') return 'Email or password is not correct.'
  if (error.code === '403001') return 'This account is disabled.'
  if (error.code.startsWith('409')) return 'An account with this email already exists.'
  return error.message
}

/** Form state shared by the auth screens: zod validation, submit and server errors. */
export function useAuthForm<Schema extends z.ZodObject>(
  schema: Schema,
  mutation: UseMutationResult<void, Error, z.output<Schema>>,
) {
  const [values, setValues] = useState<Record<string, string>>({})
  const [tried, setTried] = useState(false)

  const input = Object.fromEntries(
    Object.keys(schema.shape).map((key) => [key, values[key] ?? '']),
  )
  const parsed = schema.safeParse(input)
  const errors: Record<string, string> = {}
  if (tried && !parsed.success) {
    for (const issue of parsed.error.issues) errors[String(issue.path[0])] ??= issue.message
  }

  const field = (name: string) => ({
    name,
    value: values[name] ?? '',
    error: errors[name],
    onChange: (value: string) => setValues((previous) => ({ ...previous, [name]: value })),
  })

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    setTried(true)
    if (mutation.isPending) return
    mutation.reset()
    if (parsed.success) mutation.mutate(parsed.data)
  }

  const serverError = mutation.error ? serverMessageFor(mutation.error) : ''

  return { field, onSubmit, pending: mutation.isPending, serverError }
}
