import { Button } from "@/components/Button";
import type { Page } from "@/api/admin/models";

interface PagerProps {
  page: Page<unknown>;
  onPage: (page: number) => void;
}

export function Pager({ page, onPage }: PagerProps) {
  const last = Math.max(page.totalPages - 1, 0);

  return (
    <nav aria-label="Pages" className="flex items-center justify-between gap-3 text-muted-foreground">
      <span>
        {page.totalItems} {page.totalItems === 1 ? "result" : "results"} · page{" "}
        {page.currentPage + 1} of {last + 1}
      </span>
      <div className="flex gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={page.currentPage <= 0}
          onClick={() => onPage(page.currentPage - 1)}
        >
          Previous
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={page.currentPage >= last}
          onClick={() => onPage(page.currentPage + 1)}
        >
          Next
        </Button>
      </div>
    </nav>
  );
}
