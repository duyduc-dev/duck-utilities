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

```bash
# Using the provided script
./scripts/start_free_claude_code.sh

# Or with Docker Compose (includes postgres, redis, free-claude-code)
docker-compose up -d free-claude-code
```

The free-claude-code server will be available at `http://localhost:8082` with:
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
uv run uvicorn src.main:app --reload --port 8000
```

Open `http://localhost:8000/docs` for API documentation.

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
├── Dockerfile          # Container image
└── .env.example        # Environment template
```

## Docker Compose

Full stack with shared infrastructure:

```bash
docker-compose up -d
```

Services:
- `postgres:5432` - Shared PostgreSQL
- `redis:6379` - Shared Redis
- `free-claude-code:8082` - LLM proxy server
- `backend:8080` - Spring Boot API
- `frontend:5173` - React frontend
- `agent:8000` - Python agent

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
