"""Prints the input tokens of the first model call of a chat reply, part by part, for four cases.

Run from duckutils-agent:  uv run python scripts/measure_prompt_tokens.py [--detail]

It builds the request the way ChatReplyService does (the real prompts, tool set and history) and
captures what would be sent to the model: nothing is sent. Tokens are estimated with tiktoken
(cl100k_base) when it is installed, otherwise as characters / 4. The count is an estimate: a
different tokenizer gives different numbers, but the same proportions.
"""

import asyncio
import json
import re
import sys
import uuid
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from langchain_core.messages import AIMessageChunk  # noqa: E402
from langchain_core.utils.function_calling import convert_to_openai_tool  # noqa: E402
from pydantic import SecretStr  # noqa: E402

from src.core.config import Settings  # noqa: E402
from src.llm.catalog import ModelCatalog, ModelInfo  # noqa: E402
from src.services.chat import reply_service as reply_module  # noqa: E402
from src.services.chat import chat_tools as tools_module  # noqa: E402
from src.services.chat.browser_requests import BrowserRequests  # noqa: E402
from src.services.chat.reply_service import ChatReplyService  # noqa: E402

try:
    import tiktoken

    _ENCODING = tiktoken.get_encoding("cl100k_base")

    def count(text: str) -> int:
        return len(_ENCODING.encode(text))

except Exception:  # not installed, or its data cannot be loaded offline

    def count(text: str) -> int:
        return round(len(text) / 4)


_BLOCK = re.compile(r"<(\w+)>.*?</\1>", re.DOTALL)


class CapturingModel:
    """Stands for the model: keeps the tools and the messages of its first call, answers "ok"."""

    def __init__(self):
        self.tools = []
        self.messages = []

    def bind_tools(self, tools):
        self.tools = list(tools)
        return self

    async def astream(self, messages):
        if not self.messages:
            self.messages = list(messages)
        yield AIMessageChunk(content="ok")


def text_of(content) -> str:
    if isinstance(content, str):
        return content
    return " ".join(part.get("text", "") for part in content if isinstance(part, dict))


def turns(count_of_turns: int) -> list[dict]:
    question = (
        "How does the garbage collector in Python decide which objects to free, and when? " * 2
    )
    answer = (
        "Python frees an object as soon as its reference count reaches zero. A cyclic collector "
        "then looks for groups of objects that only refer to each other. " * 4
    )
    history = []
    for _ in range(count_of_turns):
        history += [
            {"role": "user", "content": question},
            {"role": "assistant", "content": answer},
        ]
    return history


def question_turn(text="What is the difference between a process and a thread?") -> dict:
    return {"role": "user", "content": text}


MEMORY = {
    "custom_instructions": "Answer briefly. I am a backend developer.",
    "search_chats": True,
    "generate_memory": True,
    "include_sensitive": False,
    "documents": [
        {
            "id": "m1",
            "category": "you",
            "title": "About me",
            "description": "",
            "content": "Backend developer in Ho Chi Minh City. Uses Java and Python. Prefers short answers. "
            * 3,
        },
        *(
            {
                "id": f"m{number}",
                "category": category,
                "title": f"Title {number}",
                "description": "A short description of what this document holds about the topic.",
                "content": "content " * 50,
            }
            for number, category in enumerate(
                ["topic", "area", "person", "topic", "area", "topic"], start=2
            )
        ),
    ],
}

ARTIFACTS = {
    "items": [
        {
            "id": "a1",
            "title": "Study notes on operating systems",
            "version": 3,
            "content": "# Processes\n" + "Text of the notes. " * 120,
        },
        {"id": "a2", "title": "Plan", "version": 1, "content": None},
    ],
    "focused_id": "a1",
    "selection": None,
}

CASES = {
    "plain question": {"messages": [question_turn()]},
    "browser connected": {"messages": [question_turn("Screenshot youtube")], "browser": True},
    "artifact open": {
        "messages": [question_turn("Shorten the first section")],
        "artifacts": ARTIFACTS,
    },
    "memory + 10 earlier turns": {
        "messages": [*turns(5), question_turn()],
        "memory": MEMORY,
    },
}


async def build(case: dict, settings: Settings) -> dict:
    model = CapturingModel()
    reply_module.get_llm = lambda *args, **kwargs: model
    tools_module.get_llm = reply_module.get_llm

    class LLM:
        catalog = ModelCatalog(
            additional_models=[
                ModelInfo(
                    id="m",
                    name="m",
                    provider="free_claude_code",
                    api_key=SecretStr("k"),
                    supports_tools=True,
                )
            ]
        )

    service = ChatReplyService(LLM(), None, settings)
    answer = await service.answer_with_tools(
        case["messages"],
        None,
        config={"configurable": {"emit": lambda *args, **fields: None}},
        step_id="reply",
        run_id=str(uuid.uuid4()),
        artifacts=case.get("artifacts"),
        memory=case.get("memory"),
        browser=BrowserRequests() if case.get("browser") else None,
        user_id="alice",
    )
    assert answer == "ok", answer
    return {
        "system": text_of(model.messages[0].content),
        "history": [text_of(message.content) for message in model.messages[1:]],
        "tools": {tool.name: json.dumps(convert_to_openai_tool(tool)) for tool in model.tools},
    }


def parts_of(request: dict) -> list[tuple[str, int]]:
    """(part, tokens): each tagged block of the system prompt, the rest of it, each tool, the history."""
    system = request["system"]
    parts = [
        (f"prompt <{match.group(1)}>", count(match.group(0))) for match in _BLOCK.finditer(system)
    ]
    rest = _BLOCK.sub("", system)
    parts.append(("prompt: text outside blocks (memory/artifact/date lines)", count(rest)))
    parts += [(f"tool {name}", count(definition)) for name, definition in request["tools"].items()]
    parts.append(
        (f"history ({len(request['history'])} messages)", count("\n".join(request["history"])))
    )
    return parts


def totals(request: dict) -> dict:
    return {
        "system prompt": count(request["system"]),
        f"tools ({len(request['tools'])})": sum(count(d) for d in request["tools"].values()),
        "history": count("\n".join(request["history"])),
    }


async def main(detail: bool) -> None:
    settings = Settings()
    results = {name: await build(case, settings) for name, case in CASES.items()}

    print(
        f"tokenizer: {'tiktoken cl100k_base' if '_ENCODING' in globals() else 'characters / 4'}\n"
    )
    print("| part | " + " | ".join(results) + " |")
    print("|---|" + "---|" * len(results))
    rows = [{key: value for key, value in totals(request).items()} for request in results.values()]
    keys = ["system prompt", "history"]
    for key in keys:
        print(f"| {key} | " + " | ".join(str(row[key]) for row in rows) + " |")
    print(
        "| tools | "
        + " | ".join(
            f"{[v for k, v in row.items() if k.startswith('tools')][0]} ({len(request['tools'])})"
            for row, request in zip(rows, results.values())
        )
        + " |"
    )
    print("| **total** | " + " | ".join(f"**{sum(row.values())}**" for row in rows) + " |")

    if detail:
        for name, request in results.items():
            print(f"\n## {name}")
            for part, tokens in parts_of(request):
                print(f"{tokens:6d}  {part}")


if __name__ == "__main__":
    asyncio.run(main("--detail" in sys.argv))
