import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { FileTextIcon, MagnifyingGlassIcon, PlusIcon } from "@phosphor-icons/react";
import type { ArtifactSummary } from "@/api/artifacts/models";
import { Button } from "@duckutils/ui-kit/components/Button";
import { Input } from "@duckutils/ui-kit/components/Input";
import { Skeleton } from "@duckutils/ui-kit/components/Skeleton";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useArtifacts } from "@/queries/artifacts/list";
import { useCreateArtifact } from "@/queries/artifacts/create";
import { ArtifactCard } from "./components/ArtifactCard";
import { groupByPinned } from "./service";
import { useT } from "@/i18n";
import { messageText } from "@/utilities/message";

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
  const { t } = useT();
  const [search, setSearch] = useState("");
  const query = useDebouncedValue(search.trim());
  const { data, error, isPending, isFetching, refetch } = useArtifacts(query);
  const create = useCreateArtifact();
  const navigate = useNavigate();

  const { pinned, others } = groupByPinned(data ?? []);
  const isEmpty = !!data && data.length === 0;

  const handleCreate = () =>
    create.mutate(
      { type: "doc", title: t("artifacts:untitled") },
      {
        onSuccess: (artifact) =>
          void navigate({ to: "/artifacts/$id", params: { id: artifact.id } }),
      },
    );

  return (
    <div className="flex flex-col gap-6 p-4 lg:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[28px]/9 font-semibold tracking-[-0.02em]">{t("nav:library")}</h1>
          <p className="text-muted-foreground">{t("artifacts:hint")}</p>
        </div>
        <Button disabled={create.isPending} onClick={handleCreate}>
          <PlusIcon aria-hidden />
          {t("artifacts:new")}
        </Button>
      </div>

      {create.error ? (
        <p role="alert" className="text-destructive">
          {t("artifacts:createFailed")} {messageText(create.error.message, t)}
        </p>
      ) : null}

      <div className="relative max-w-sm">
        <MagnifyingGlassIcon
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          type="search"
          aria-label={t("artifacts:search")}
          placeholder={t("artifacts:searchHint")}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="pl-8"
        />
      </div>

      {isPending ? (
        <div className={GRID} aria-label={t("artifacts:loading")}>
          {Array.from({ length: 6 }, (_, index) => (
            <Skeleton key={index} className="h-44 w-full" />
          ))}
        </div>
      ) : error && !data ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-destructive px-3 py-2.5 text-destructive"
        >
          <span>
            {t("artifacts:loadFailed")} {messageText(error.message, t)}
          </span>
          <Button variant="outline" size="sm" disabled={isFetching} onClick={() => void refetch()}>
            {t("common:actions.tryAgain")}
          </Button>
        </div>
      ) : isEmpty ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed px-4 py-10 text-center text-muted-foreground">
          <FileTextIcon aria-hidden className="size-6" />
          <p>{query ? t("artifacts:noMatch", { query }) : t("artifacts:empty")}</p>
          {query ? null : (
            <Button variant="outline" disabled={create.isPending} onClick={handleCreate}>
              <PlusIcon aria-hidden />
              {t("artifacts:new")}
            </Button>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-6">
          <ArtifactGroup label={t("artifacts:pinned")} artifacts={pinned} />
          <ArtifactGroup
            label={pinned.length > 0 ? t("artifacts:recent") : t("artifacts:all")}
            artifacts={others}
          />
        </div>
      )}
    </div>
  );
}
