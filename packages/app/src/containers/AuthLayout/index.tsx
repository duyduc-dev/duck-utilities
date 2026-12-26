import { type PropsWithChildren } from "react";
import { Logo } from "@duckutils/ui-kit/components/Logo";
import { ThemeToggle } from "@/containers/ThemeToggle";
import { LanguageMenu } from "@/containers/LanguageMenu";

const AuthLayout = ({ children }: PropsWithChildren) => (
  <div className="flex h-(--app-h) flex-col">
    <header className="glass mx-3 mt-3 flex h-[52px] shrink-0 items-center justify-between rounded-full px-4 md:mx-4 md:mt-4">
      <span className="flex items-center gap-2 text-sm font-semibold">
        <Logo className="size-6" />
        DuckAI
      </span>
      <div className="flex items-center gap-1">
        <LanguageMenu />
        <ThemeToggle />
      </div>
    </header>
    <main className="flex flex-1 items-center justify-center overflow-auto px-4 py-6">
      {children}
    </main>
  </div>
);

export default AuthLayout;
