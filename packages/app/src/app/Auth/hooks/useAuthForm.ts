import { useState, type FormEvent } from "react";
import type { UseMutationResult } from "@tanstack/react-query";
import type { z } from "zod";
import type { FieldErrors } from "@/app/Auth/models";
import { buildFieldErrors, serverMessageFor } from "@/app/Auth/service";

/** Form state shared by the auth screens: zod validation, submit and server errors. */
export function useAuthForm<Schema extends z.ZodObject>(
  schema: Schema,
  mutation: UseMutationResult<void, Error, z.output<Schema>>,
) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [tried, setTried] = useState(false);

  const input = Object.fromEntries(
    Object.keys(schema.shape).map((key) => [key, values[key] ?? ""]),
  );
  const parsed = schema.safeParse(input);
  const errors: FieldErrors = tried && !parsed.success ? buildFieldErrors(parsed.error.issues) : {};
  const serverError = mutation.error ? serverMessageFor(mutation.error) : "";

  const field = (name: string) => ({
    name,
    value: values[name] ?? "",
    error: errors[name],
    onChange: (value: string) => setValues((previous) => ({ ...previous, [name]: value })),
  });

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (mutation.isPending) return;
    mutation.reset();
    if (parsed.success) mutation.mutate(parsed.data);
  };

  return { field, onSubmit: handleSubmit, pending: mutation.isPending, serverError };
}
