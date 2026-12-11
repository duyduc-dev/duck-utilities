import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { FileTextIcon, MagnifyingGlassIcon, PlusIcon } from "@phosphor-icons/react";
import type { ArtifactSummary } from "@/api/artifacts/models";
import { Button } from "@/components/Button";
import { Input } from "@/components/Input";
import { Skeleton } from "@/components/Skeleton";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useArtifacts } from "@/queries/artifacts/list";
import { useCreateArtifact } from "@/queries/artifacts/create";
import { ArtifactCard } from "./components/ArtifactCard";
import { groupByPinned } from "./service";

const GRID = "grid grid-cols-[repeat(auto-fill,minmax(min(260px,100%),1fr))] gap-4";

function ArtifactGroup({ label, artifacts }: { label: string; artifacts: ArtifactSummary[] }) {
  if (artifacts.length === 0) return null;

  return (
    <section aria-label={label} className="flex flex-col gap-3">
      <h2 className="text-xs font-medium text-muted-foreground">{label}</h2>
      <div className={GRID}>
        {artifacts.map((artifact) => (
          <ArtifactCard key={artifact.id} artifact={artifact} />
        ))}
      </div>
    </section>
  );
}

export function ArtifactsPage() {
  const [search, setSearch] = useState("");
  const query = useDebouncedValue(search.trim());
  const { data, error, isPending, isFetching, refetch } = useArtifacts(query);
  const create = useCreateArtifact();
  const navigate = useNavigate();

  const { pinned, others } = groupByPinned(data ?? []);
  const isEmpty = !!data && data.length === 0;

  const handleCreate = () =>
    create.mutate(
      { type: "doc", title: "Untitled" },
      {
        onSuccess: (artifact) =>
          void navigate({ to: "/artifacts/$id", params: { id: artifact.id } }),
      },
    );

  return (
    <div className="flex flex-col gap-6 p-4 lg:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Library</h1>
          <p className="text-muted-foreground">Documents you and the assistant have made</p>
        </div>
        <Button disabled={create.isPending} onClick={handleCreate}>
          <PlusIcon aria-hidden />
          New document
        </Button>
      </div>

      {create.error ? (
        <p role="alert" className="text-destructive">
          Could not create the document. {create.error.message}
        </p>
      ) : null}

      <div className="relative max-w-sm">
        <MagnifyingGlassIcon
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          type="search"
          aria-label="Search documents"
          placeholder="Search by title"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="pl-8"
        />
      </div>

      {isPending ? (
        <div className={GRID} aria-label="Loading documents">
          {Array.from({ length: 6 }, (_, index) => (
            <Skeleton key={index} className="h-44 w-full" />
          ))}
        </div>
      ) : error && !data ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-destructive px-3 py-2.5 text-destructive"
        >
          <span>Could not load your documents. {error.message}</span>
          <Button variant="outline" size="sm" disabled={isFetching} onClick={() => void refetch()}>
            Try again
          </Button>
        </div>
      ) : isEmpty ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed px-4 py-10 text-center text-muted-foreground">
          <FileTextIcon aria-hidden className="size-6" />
          <p>
            {query
              ? `No documents match “${query}”.`
              : "No documents yet. Ask the assistant in a chat, or start one here."}
          </p>
          {query ? null : (
            <Button variant="outline" disabled={create.isPending} onClick={handleCreate}>
              <PlusIcon aria-hidden />
              New document
            </Button>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-6">
          <ArtifactGroup label="Pinned" artifacts={pinned} />
          <ArtifactGroup label={pinned.length > 0 ? "Recent" : "All documents"} artifacts={others} />
        </div>
      )}
    </div>
  );
}
