import { type PropsWithChildren } from "react";
import { ThemeToggle } from "@/containers/ThemeToggle";

const AuthLayout = ({ children }: PropsWithChildren) => (
  <div className="flex min-h-svh flex-col">
    <header className="flex h-14 shrink-0 items-center justify-between border-b px-4">
      <span className="text-sm font-semibold">DuckUtils</span>
      <ThemeToggle />
    </header>
    <main className="flex flex-1 items-center justify-center px-4 py-6">{children}</main>
  </div>
);

export default AuthLayout;
