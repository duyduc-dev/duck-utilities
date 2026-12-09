import type { ReactNode } from "react";

interface ToolPageProps {
  title: string;
  description: string;
  history: ReactNode;
  children: ReactNode;
}

export function ToolPage({ title, description, history, children }: ToolPageProps) {
  return (
    <div className="flex flex-1 flex-col lg:flex-row">
      {history}
      <div className="flex min-w-0 flex-1 flex-col gap-6 p-4 lg:p-6">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
          <p className="text-muted-foreground">{description}</p>
        </div>
        {children}
      </div>
    </div>
  );
}
