---
name: project-overview
description: DuckUtils monorepo structure and architecture
metadata:
  type: project
---

# DuckUtils Monorepo

A monorepo containing three services for building everyday utility applications:

## Structure

```
duck-utilities/
├── duckutils-fe/     # Frontend - React 19 + TypeScript + Vite + TailwindCSS v4 + shadcn/ui
├── duckutils-be/     # Backend - Spring Boot 3.3 + Java 21 (multi-module)
└── duckutils-agent/  # Agent - Python FastAPI + LangGraph + PostgreSQL
```

## Services

### 🎨 duckutils-fe (Frontend)
- **Framework**: React 19 + TypeScript + Vite
- **Styling**: TailwindCSS v4 + shadcn/ui (Base UI)
- **State Management**: React Compiler for automatic memoization
- **Routing**: TanStack Router with code splitting
- **Package Manager**: pnpm
- **Port**: 5173 (dev)
- **Key components**: AppSidebar with collapsible nav, Layout with theme toggle, Dashboard with stat cards

### ☕ duckutils-be (Backend) - Multi-module Spring Boot
Modules. The user wants feature modules independent of each other: each depends only on `common-module`, only `core-module` imports them, and needs across modules are interfaces (`ports`) implemented in `core-module`.
- `common-module` - Shared utilities
- `db-module` - Database configuration
- `user-management-module` - User auth/management
- `storage-module` - File storage on local disk (no S3 or MinIO, by the user's choice)
- `agent-module` - Bridge to Python agent (PDF translation)
- `core-module` - Main Spring Boot app with controllers (Auth, PdfTranslation, Storage)
- **Security**: JWT authentication, Spring Security
- **Database**: PostgreSQL with Flyway migrations
- **Port**: 8080

### 🤖 duckutils-agent (AI Agent)
- **Framework**: FastAPI + LangGraph
- **Database**: PostgreSQL (shared) with asyncpg + langgraph-checkpoint-postgres
- **Vector Store**: ChromaDB / pgvector
- **LLM Providers**: OpenAI, Anthropic, Gemini, Azure OpenAI, free-claude-code
- **Package Manager**: uv (Python 3.12)
- **Port**: 8002
- **Key features**: PDF Translation Agent (local mode for development, otherwise files go through the backend API; Vietnamese support), LangGraph orchestrator

## Infrastructure
No Docker config in the repo; run services locally.
- PostgreSQL 5432, Redis 6379, free-claude-code 8082

## Key Files to Remember
- Root: `README.md`
- Frontend: `duckutils-fe/package.json`, `duckutils-fe/src/routes/`, `duckutils-fe/src/components/`
- Backend: `duckutils-be/pom.xml`, `duckutils-be/*-module/`
- Agent: `duckutils-agent/pyproject.toml`, `duckutils-agent/src/main.py`, `duckutils-agent/src/agents/`

## Development Commands
```bash
# Frontend
cd duckutils-fe && pnpm install && pnpm run dev

# Backend (requires SDKMAN)
cd duckutils-be && sdk install java 21.0.4-tem && sdk install maven 3.9.8 && mvn spring-boot:run

# Agent
cd duckutils-agent && uv sync && uv run python src/main.py
```