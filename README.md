# DuckUtils - Monorepo for Everyday Utilities

A monorepo containing three services for building everyday utility applications:

## Structure

```
duck_utilitis/
├── duckutils-fe/     # Frontend - React + TypeScript + Vite + TailwindCSS + shadcn/ui
├── duckutils-be/     # Backend - Java Spring Boot + PostgreSQL
├── duckutils-agent/  # Agent - Python FastAPI + LangGraph + PostgreSQL
└── docker-compose.yml # Shared infrastructure
```

## Services

### 🎨 duckutils-fe (Frontend)
- **Framework**: React 19 + TypeScript + Vite
- **Styling**: TailwindCSS v4 + shadcn/ui (Base UI)
- **State Management**: React Compiler for automatic memoization
- **Package Manager**: pnpm
- **Port**: 5173 (dev), 80 (prod via nginx)

**Quick Start:**
```bash
cd duckutils-fe
pnpm install
pnpm run dev
```

### ☕ duckutils-be (Backend)
- **Framework**: Spring Boot 3.3 + Java 21
- **Database**: PostgreSQL with Flyway migrations
- **Security**: JWT authentication, Spring Security
- **Build Tool**: Maven
- **Java Version Manager**: SDKMAN
- **Port**: 8080

**Quick Start:**
```bash
cd duckutils-be
# Requires SDKMAN with Java 21 and Maven 3.9+
sdk install java 21.0.4-tem
sdk install maven 3.9.8
mvn spring-boot:run
```

### 🤖 duckutils-agent (AI Agent)
- **Framework**: FastAPI + LangGraph
- **Database**: PostgreSQL (shared) with asyncpg
- **Vector Store**: ChromaDB / pgvector
- **LLM Providers**: OpenAI, Anthropic, Gemini, Azure OpenAI
- **Package Manager**: uv
- **Port**: 8000

**Quick Start:**
```bash
cd duckutils-agent
uv sync
uv run python src/main.py
```

## Infrastructure

All services share a single PostgreSQL and Redis instance managed via docker-compose:

```bash
# Start all infrastructure
docker-compose up -d postgres redis

# Start all services
docker-compose up -d

# View logs
docker-compose logs -f

# Stop all
docker-compose down
```

## Development

### Prerequisites
- Docker & Docker Compose
- Node.js 22+ (for frontend)
- Java 21 + Maven 3.9+ (for backend)
- Python 3.11+ + uv (for agent)
- SDKMAN (recommended for Java version management)

### Environment Variables

Each service has its own `.env` file. Copy from `.env.example`:

```bash
# Frontend
cp duckutils-fe/.env.example duckutils-fe/.env

# Backend
cp duckutils-be/.env.example duckutils-be/.env

# Agent
cp duckutils-agent/.env.example duckutils-agent/.env
```

### Database Migrations

- **Backend**: Flyway migrations in `duckutils-be/src/main/resources/db/migration/`
- **Agent**: LangGraph checkpoint tables auto-created on startup

## API Documentation

- **Backend**: http://localhost:8080/swagger-ui.html
- **Agent**: http://localhost:8000/docs

## Testing

```bash
# Frontend
cd duckutils-fe && pnpm run test

# Backend
cd duckutils-be && mvn test

# Agent
cd duckutils-agent && uv run pytest
```

## Building for Production

```bash
# Build all Docker images
docker-compose build

# Or build individually
cd duckutils-fe && docker build -t duckutils/duckutils-fe .
cd duckutils-be && docker build -t duckutils/duckutils-be .
cd duckutils-agent && docker build -t duckutils/duckutils-agent .
```

## License

MIT