import { z } from 'zod'

const email = z
  .string()
  .trim()
  .min(1, 'Enter your email')
  .pipe(z.email('Enter a valid email address'))

const optionalName = z
  .string()
  .trim()
  .max(100, 'At most 100 characters')
  .transform((value) => value || undefined)

export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Enter your password'),
})

export const registerSchema = z.object({
  firstName: optionalName,
  lastName: optionalName,
  email,
  password: z.string().min(8, 'Use at least 8 characters').max(128, 'At most 128 characters'),
})

export type LoginValues = z.output<typeof loginSchema>
export type RegisterValues = z.output<typeof registerSchema>
