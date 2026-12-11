"""The tool a model calls to search the web (DuckDuckGo, no API key)."""

import asyncio
from typing import Literal

from ddgs import DDGS
from langchain_core.tools import BaseTool
from pydantic import BaseModel, Field

from src.tools.registry import register

_SNIPPET_MAX_CHARACTERS = 400
# tried one after the other; "auto" can pick a backend that returns links we cannot open
_BACKENDS = ["bing", "yahoo", "google"]


class WebSearchInput(BaseModel):
    query: str = Field(
        min_length=1,
        max_length=300,
        description="What to search for. Short keywords work best.",
    )
    max_results: int = Field(
        default=6,
        ge=1,
        le=10,
        description="How many results to return",
    )
    time_limit: Literal["d", "w", "m", "y"] | None = Field(
        default=None,
        description="Only pages from the last day (d), week (w), month (m) or year (y)",
    )


class WebSearchTool(BaseTool):
    name: str = "web_search"
    description: str = (
        "Search the web for current or unknown information. Returns titles, URLs and short "
        "snippets. Use fetch_url on the best URLs to read the full page before you answer, "
        "and cite the URLs you used."
    )
    args_schema: type[BaseModel] = WebSearchInput

    async def _arun(
        self,
        query: str,
        max_results: int = 6,
        time_limit: str | None = None,
    ) -> str:
        # a search engine often fails once and answers the next time: try the next one
        results = []
        error = ""
        for backend in _BACKENDS:
            try:
                # the library is synchronous
                found = await asyncio.to_thread(
                    DDGS(timeout=10).text,
                    query,
                    max_results=max_results,
                    timelimit=time_limit,
                    backend=backend,
                )
            except Exception as exc:
                error = str(exc) or type(exc).__name__
                continue

            results = [r for r in found if (r.get("href") or "").startswith("http")]
            if results:
                break

        if not results:
            if error:
                return f"Search failed: {error}. Try again or use other keywords."

            return "No results. Try other keywords."

        lines = []
        for number, result in enumerate(results, start=1):
            snippet = (result.get("body") or "")[:_SNIPPET_MAX_CHARACTERS]
            lines.append(f"{number}. {result.get('title', '')}\n   {result['href']}\n   {snippet}")

        return "\n\n".join(lines)

    def _run(self, *args, **kwargs) -> str:
        raise NotImplementedError("use ainvoke")


register(WebSearchTool())
