# Tools a model can call (agent)

For agents where **the model chooses** what to run. The PDF translation steps run in a fixed
order; `translate_pdf` offers that whole agent as one tool. The design follows `utiad-agent`.

| File | Role |
|---|---|
| `src/tools/registry.py` | `@register` and `get_tools(names)` |
| `src/agents/common/tool_loop.py` | `run_tool_loop()`: call the model, run its tools, repeat |
| `src/agents/common/llm.py` | `get_llm(settings)`: `DEFAULT_MODEL` through the proxy |

## 1. Write a tool

A tool is a class based on LangChain's `BaseTool`, one per file, in a folder for its domain
under `src/tools/`:

| Folder | Tools |
|---|---|
| `pdf/` | `translate_pdf` (and `chat_translate_pdf`, built for each chat run) |
| `web/` | `web_search`, `fetch_url` (opens the page in a real browser through the browser service: `docs/browser.md`), `view_page` (the fallback when `fetch_url` gets no usable text: the browser service takes a picture of one screen of the page and the *model* looks at it; `offset` reads further down), `screenshot_url` (built for each chat run; the picture goes to the *user*, as a file on the reply) |
| `file/` | `create_file`, `read_attachment` (built for each chat run) |
| `artifact/` | `create_artifact`, `read_artifact`, `update_artifact` (built for each chat run; the backend saves the document; the last two only when the conversation has documents) |
| `image/` | `generate_image` (built for each chat run; free Pollinations API) |
| `user/` | `ask_user` (built for each run; asks the user to pick an option and ends the reply; the choice comes back as the next message; a tool with `metadata = {"ends_turn": True}` ends the loop) |
| `utility/` | `calculator`, `current_time` |

A tool that wants the model to look at a picture returns a dict with `model_images` (a list of `{"media_type", "data"}`,
base64). `run_tool_loop` keeps it out of the text result and shows it to the model as an image after the tool results
(`view_page` does this). The browser service is called through `src/clients/browser_client.py`.

A new tool goes in the folder that fits it, or in a new folder with its own `__init__.py`.
`src/tools/pdf/translate_pdf.py` is a real one. The shape:

```python
class SearchInput(BaseModel):
    query: str = Field(description="What to look for")


class SearchDocumentsTool(BaseTool):
    name: str = "search_documents"
    description: str = "Search the user's documents and return matching passages."
    args_schema: type[BaseModel] = SearchInput

    async def _arun(self, query: str) -> str:
        ...

    def _run(self, query: str) -> str:
        raise NotImplementedError("use ainvoke")


register(SearchDocumentsTool())
```

`_arun` and `_run` are what LangChain calls; callers use `ainvoke`. The description and the
field descriptions are what the model reads to decide when and how to call the tool.

Then import the module in `src/tools/__init__.py`, or it is never registered:

```python
from src.tools.documents import document_search
```

A slow tool sets `metadata = {"timeout_seconds": ...}`; others get `TOOL_TIMEOUT_SECONDS`.

## 2. Use it in an agent node

```python
answer = await run_tool_loop(
    get_llm(deps.settings),
    [SystemMessage("..."), HumanMessage(state["message"])],
    get_tools(["search_documents"]),
    config=config,
    step_id=MY_STEP.id,
)
```

## What the loop does

- Stops after 6 rounds of tool calls (`max_iterations`), then asks for a final answer.
- Gives each call `TOOL_TIMEOUT_SECONDS`, unless the tool sets its own. The timeout only interrupts `async` tools in time;
  a blocking function keeps running in its thread.
- Returns errors to the model as text, so it can try again.
- Sends `token`, `tool_call` and `tool_result` events to the client.

## Rules for tools

The model picks the arguments, and document text can try to steer it. So a tool must check its
own input, take the user id from the run (never as an argument), and only do what that user may do.

`translate_pdf` does not check which user owns a file: in `api` mode it reads with the agent's
internal key. Check ownership before giving it to a model that serves end users.
