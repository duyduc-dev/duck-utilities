import { Tooltip, TooltipContent, TooltipTrigger } from "@duckutils/ui-kit/components/Tooltip";
import { useT } from "@/i18n";

interface TokenUsageProps {
  inputTokens: number;
  outputTokens: number;
}

/** What a reply cost: rounded on the line, exact in the tooltip. */
export function TokenUsage({ inputTokens, outputTokens }: TokenUsageProps) {
  const { t, language } = useT();
  const short = new Intl.NumberFormat(language, {
    notation: "compact",
    maximumFractionDigits: 1,
  });
  const exact = t("chat:tokens.exact", {
    input: inputTokens.toLocaleString(language),
    output: outputTokens.toLocaleString(language),
  });

  return (
    <Tooltip>
      <TooltipTrigger aria-label={exact} className="cursor-default px-2 text-muted-foreground">
        {t("chat:tokens.short", {
          input: short.format(inputTokens),
          output: short.format(outputTokens),
        })}
      </TooltipTrigger>
      <TooltipContent>{exact}</TooltipContent>
    </Tooltip>
  );
}
