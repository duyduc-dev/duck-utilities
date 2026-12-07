# DuckUtils Agent

FastAPI + LangGraph multi-agent service with PostgreSQL memory and free-claude-code integration.

## Architecture

- **Framework**: FastAPI + LangGraph
- **Database**: PostgreSQL (asyncpg) + Redis
- **LLM Providers**: Multi-provider factory (OpenAI, Anthropic, Gemini, Azure, free-claude-code)
- **Package Manager**: uv
- **Python**: 3.14.10

## Quick Start

### 1. Start free-claude-code server

Run [free-claude-code](https://github.com/alishahryar1/free-claude-code) locally. It should be available at `http://localhost:8082` with:
- OpenAI Chat Completions: `POST /v1/chat/completions`
- OpenAI Models: `GET /v1/models`
- Anthropic Messages: `POST /v1/messages`

Configure providers in the Admin UI at `http://localhost:8082/admin`

### 2. Configure environment

```bash
cp .env.example .env
# Edit .env with your settings
```

Key settings for free-claude-code:
```dotenv
FREE_CLAUDE_CODE_ENABLED=true
FREE_CLAUDE_CODE_BASE_URL=http://localhost:8082
FREE_CLAUDE_CODE_API_KEY=free-claude-code
FREE_CLAUDE_CODE_MODEL=claude-3-5-sonnet-20241022
```

### 3. Install dependencies

```bash
uv sync --dev
```

### 4. Run the agent

```bash
# Development
uv run python src/main.py

# Or with uvicorn
uv run uvicorn src.main:app --reload --port 8002
```

Open `http://localhost:8002/docs` for API documentation.

### 5. Run tests

```bash
# Unit tests
uv run pytest tests/ -v

# Integration tests (requires running free-claude-code server)
uv run pytest tests/ -v -m integration
```

## LLM Provider Factory

The agent uses a multi-provider LLM factory (`src/llm/factory.py`) supporting:

| Provider | Configuration |
|----------|---------------|
| OpenAI | `LLM_FALLBACK_PROVIDER=openai` |
| Anthropic | `LLM_FALLBACK_PROVIDER=anthropic` |
| Google Gemini | `LLM_FALLBACK_PROVIDER=gemini` |
| Azure OpenAI | `LLM_FALLBACK_PROVIDER=azure_openai` |
| **free-claude-code** | `LLM_FALLBACK_PROVIDER=free_claude_code` |

### Using free-claude-code as provider

```python
from llm.factory import LLMFactory
from llm.types import ModelProvider

# Create provider directly
provider = LLMFactory.create_provider(ModelProvider.FREE_CLAUDE_CODE)

# Or use with model_id="free_claude_code" in agent config
```

## Project Structure

```
duckutils-agent/
├── src/
│   ├── core/           # Config, security, logging, exceptions
│   ├── db/             # Database session, models
│   ├── llm/            # LLM providers, factory, types
│   │   ├── providers/
│   │   │   ├── free_claude_code.py  # free-claude-code HTTP client
│   │   │   └── __init__.py
│   │   ├── factory.py   # Multi-provider factory
│   │   └── types.py     # Shared types
│   ├── api/            # FastAPI routes
│   └── main.py         # Application entry
├── tests/              # Unit and integration tests
├── scripts/            # Helper scripts
├── pyproject.toml      # Dependencies (uv)
└── .env.example        # Environment template
```

## Development

### Adding a new LLM provider

1. Create provider in `src/llm/providers/`
2. Implement `BaseLLMProvider` interface
3. Register in `src/llm/factory.py`
4. Add config in `src/core/config.py`

### Running with different Python versions

The project requires Python 3.14.10 exactly (see `pyproject.toml`). Use SDKMAN or uv to manage:

```bash
# With uv (recommended)
uv python install 3.14.10
uv python pin 3.14.10
```

## License

MIT

## PDF translation: optional features

All are on by default. The layout model is used only once its file is downloaded.

**Layout detection model** (keeps more tables, formulas and images untouched):

```bash
uv sync --extra dev --extra layout
uv run python scripts/download_layout_model.py
```

An empty `PDF_TRANSLATION_LAYOUT_MODEL_PATH` turns it off
(Apache-2.0, 130 MB, sha256 `77afb2caa74dd13240d087d2eced91d7fcd2caebd16006a0a66162fc8707ff0e`).

**Scanned pages:** install Tesseract (`brew install tesseract`, plus `tesseract-lang` for sources other
than English). `PDF_TRANSLATION_OCR=false` turns it off.

**Context options:** `PDF_TRANSLATION_NAME_RECORD`, `PDF_TRANSLATION_MEMORY`, `PDF_TRANSLATION_RELATIONS`.
Compare them with `scripts/pdf_quality.py`.
