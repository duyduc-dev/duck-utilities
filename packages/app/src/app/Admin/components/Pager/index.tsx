import { Button } from "@duckutils/ui-kit/components/Button";
import type { Page } from "@/api/admin/models";
import { useT } from "@/i18n";

interface PagerProps {
  page: Page<unknown>;
  onPage: (page: number) => void;
}

export function Pager({ page, onPage }: PagerProps) {
  const { t, language } = useT();
  const last = Math.max(page.totalPages - 1, 0);

  return (
    <nav
      aria-label={t("admin:pager.label")}
      className="flex items-center justify-between gap-3 text-muted-foreground"
    >
      <span>
        {t("admin:pager.results", { count: page.totalItems })} ·{" "}
        {t("admin:pager.page", {
          page: (page.currentPage + 1).toLocaleString(language),
          total: (last + 1).toLocaleString(language),
        })}
      </span>
      <div className="flex gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={page.currentPage <= 0}
          onClick={() => onPage(page.currentPage - 1)}
        >
          {t("admin:pager.previous")}
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={page.currentPage >= last}
          onClick={() => onPage(page.currentPage + 1)}
        >
          {t("admin:pager.next")}
        </Button>
      </div>
    </nav>
  );
}
