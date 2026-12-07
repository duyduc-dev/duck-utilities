"""Alembic environment configuration for DuckUtils Agent."""

import sys
from logging.config import fileConfig
from pathlib import Path

from sqlalchemy import engine_from_config, pool, text
from alembic import context

# Add src to path so we can import our modules
sys.path.append(str(Path(__file__).resolve().parents[1]))

# Import our settings and Base
from src.core.config import get_settings
from src.db.session import Base

# Import all models so they're registered with Base.metadata
import src.models  # noqa: F401
from src.db.migration_loader import enable_folder_migrations

enable_folder_migrations()

# Alembic Config object
config = context.config

# Configure logging
if config.config_file_name is not None:
    fileConfig(config.config_file_name)

# Target metadata for autogenerate
target_metadata = Base.metadata


def get_database_url() -> str:
    """Get database URL from settings (sync version for alembic)."""
    settings = get_settings()
    return settings.database_url_sync


def get_schema() -> str:
    """Get database schema from settings."""
    settings = get_settings()
    return settings.db_schema


def include_object(obj, name, type_, reflected, compare_to) -> bool:
    """Leave LangGraph's checkpoint tables alone: the library manages them."""
    return not (type_ == "table" and name.startswith("checkpoint"))


def run_migrations_offline() -> None:
    """Run migrations in 'offline' mode."""
    url = get_database_url()
    schema = get_schema()
    context.configure(
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
    )

    with context.begin_transaction():
        if schema:
            context.execute(f"CREATE SCHEMA IF NOT EXISTS {schema}")
            context.execute(f"SET search_path TO {schema}")
        context.run_migrations()


def run_migrations_online() -> None:
    """Run migrations in 'online' mode."""
    # Override sqlalchemy.url in config with our dynamic URL
    configuration = config.get_section(config.config_ini_section, {})
    configuration["sqlalchemy.url"] = get_database_url()

    connectable = engine_from_config(
        configuration,
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
    )

    schema = get_schema()

    with connectable.connect() as connection:
        # Set search_path for the schema
        if schema:
            connection.execute(text(f"CREATE SCHEMA IF NOT EXISTS {schema}"))
            connection.execute(text(f"SET search_path TO {schema}"))
            # Commit, or this implicit transaction swallows the migrations
            connection.commit()

        context.configure(
            connection=connection,
            target_metadata=target_metadata,
            include_object=include_object,
        )

        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()