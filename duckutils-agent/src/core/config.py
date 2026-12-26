"""Configuration settings for DuckAI Agent"""

from functools import lru_cache
from typing import List, Literal, Optional
from pydantic_settings import BaseSettings, SettingsConfigDict
from pydantic import Field


class Settings(BaseSettings):
    """Application settings loaded from environment variables"""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    # App
    app_env: str = "dev"
    app_name: str = "duckutils-agent"
    app_version: str = "0.1.0"
    debug: bool = False
    log_level: str = "INFO"
    log_dir: str = "tmp/log"  # relative to the agent folder; empty = console only
    host: str = "0.0.0.0"
    port: int = 8002

    # API
    api_prefix: str = "/api/v1"
    cors_allow_origins: str = "http://localhost:5173,http://localhost:3000"
    user_id_header: str = "X-User-Id"
    sse_keepalive_seconds: int = 15

    # Queue
    max_concurrent_runs: int = 4
    max_queued_runs: int = 20

    # Database
    db_host: str = "localhost"
    db_port: int = 5432
    db_user: str = "postgres"
    db_password: str = "postgres"
    db_name: str = "duckutils"
    db_schema: str = "agent_workspace"
    db_pool_max_size: int = 10
    db_connect_timeout_seconds: int = 10
    langgraph_setup_on_startup: bool = True

    @property
    def database_url(self) -> str:
        # asyncpg gets the schema through connect_args (see db/session.py)
        return f"postgresql+asyncpg://{self.db_user}:{self.db_password}@{self.db_host}:{self.db_port}/{self.db_name}"

    @property
    def database_url_sync(self) -> str:
        return f"postgresql://{self.db_user}:{self.db_password}@{self.db_host}:{self.db_port}/{self.db_name}?options=-c%20search_path%3D{self.db_schema}"

    @property
    def cors_origins_list(self) -> List[str]:
        return [origin.strip() for origin in self.cors_allow_origins.split(",")]

    # Encryption
    encryption_key: str = ""

    # LLM
    llm_fallback_provider: str = ""
    llm_fallback_model: str = ""
    llm_fallback_base_url: str = ""
    llm_fallback_api_key: str = ""
    azure_openai_proxy_url: str = ""
    llm_ca_bundle: str = ""
    llm_cache_ttl_seconds: int = 60
    llm_timeout_seconds: int = 120
    llm_client_max_retries: int = 3
    llm_reasoning_effort: str = ""
    requirement_llm_concurrency: int = 6

    # Free Claude Code Server (https://github.com/alishahryar1/free-claude-code)
    free_claude_code_enabled: bool = False
    free_claude_code_base_url: str = "http://localhost:8082"
    # where the admin config is read for the model list; empty: the base URL
    free_claude_code_config_url: str = ""
    free_claude_code_api_key: str = "free-claude-code"
    free_claude_code_model: str = "claude-3-5-sonnet-20241022"
    free_claude_code_timeout_seconds: int = 300
    # Longest silence of a streamed reply of the chat model. Behind the proxy, openai models send
    # nothing while they write the arguments of a tool call (a long document takes minutes)
    free_claude_code_stream_chunk_timeout_seconds: int = Field(
        default=300,
        ge=1,
    )
    free_claude_code_max_retries: int = 3

    # File processing (requirements agent)
    requirement_max_file_bytes: int = 52428800
    requirement_max_pages: int = 100
    requirement_max_image_pixels: int = 40000000
    requirement_max_visual_requests: int = 32
    requirement_visual_max_attempts: int = 2

    # PDF translation: pages sent to the LLM at the same time
    pdf_translation_batch_chars: int = Field(
        default=3000,
        ge=1,
    )  # source text per LLM request
    pdf_translation_concurrency: int = Field(
        default=4,
        ge=1,
    )
    # Layout detection model; empty, or no file there: only the reading rules
    pdf_translation_layout_model_path: str = "ml-models/pp-doclayout-plus-l/inference.onnx"
    pdf_translation_ocr: bool = True  # read scanned pages with Tesseract
    # Ideas from the DelTA paper
    pdf_translation_name_record: bool = True  # one more request per batch
    pdf_translation_memory: bool = True  # earlier translations that fit are sent along
    pdf_translation_relations: bool = True  # sends the section heading and referenced captions

    # PDF to Word: longest a conversion may take
    pdf_to_word_timeout_seconds: int = Field(
        default=1800,
        ge=1,
    )

    # Tools
    tool_timeout_seconds: int = 30
    # Tools the chat model may call, comma separated; empty = chat without tools
    chat_tools: str = "current_time,calculator,translate_pdf,web_search,fetch_url,view_page,screenshot_url,generate_image,create_file,read_attachment,create_artifact,read_artifact,update_artifact,ask_user,ask_expert,ask_illustrator,read_memory,save_memory,delete_memory,search_chats,browser_tabs,browser_screenshot,browser_read,browser_list,browser_click,browser_type,browser_open,browser_group_tabs,browser_ungroup_tabs,browser_scroll,browser_press,browser_navigate,browser_back,browser_wait,browser_find,browser_attach,browser_detach"
    # Most tool calls one answer may use: a research needs a search and several pages
    chat_max_tool_rounds: int = Field(
        default=12,
        ge=1,
    )

    # Most specialists (ask_expert subagents) one reply may ask; 0 = none
    chat_max_specialists: int = Field(
        default=5,
        ge=0,
    )

    # A reviewer checks each finished answer of some length and corrects it if it has real errors; the
    # time it may take before the answer is kept as it is
    chat_review_enabled: bool = True
    chat_review_timeout_seconds: int = Field(
        default=90,
        ge=1,
    )

    # CLI coding mode: longest wait for the result of one tool on the user's machine (their approval
    # included), and most tool rounds of one answer
    client_tool_timeout_seconds: int = Field(
        default=600,
        ge=1,
    )
    code_max_tool_rounds: int = Field(
        default=30,
        ge=1,
    )

    # Extended thinking of the chat model: tokens it may use to reason before it answers; 0 = off (the
    # default: the system prompt already asks for reasoned answers, and not every model returns thinking).
    # A model that refuses the setting is called again without it.
    chat_thinking_budget_tokens: int = Field(
        default=0,
        ge=0,
    )
    # How hard a Claude 5 model thinks (low, medium, high, xhigh, max). These models think by themselves
    # and take no token budget; "" = the model's own default.
    chat_thinking_effort: str = "high"
    # Most tokens of one answer, on top of the thinking budget
    chat_max_output_tokens: int = Field(
        default=8000,
        ge=1,
    )

    # Easter egg: the photo sent when someone asks who Duc's girlfriend is (not in git)
    easter_egg_image_path: str = "assets/san.jpg"

    # read_attachment: Tesseract languages for a scanned PDF page, e.g. "eng+vie"; empty = no OCR
    chat_ocr_languages: str = "eng+vie"

    # Image generation (generate_image): the free Pollinations API, no key
    image_generation_url: str = "https://image.pollinations.ai/prompt"
    image_generation_model: str = "flux"
    # Optional key from enter.pollinations.ai: without it, one picture every 45 seconds per IP
    image_generation_api_key: str = ""
    image_generation_timeout_seconds: int = Field(
        default=120,
        ge=1,
    )

    # The Herdr chat route (the backend flag herdr_chat switches it on). These are server settings
    # The saved Herdr machine label to run the chat agents on; empty = the Herdr on this machine
    herdr_machine: str = ""
    # How long the chat waits for the Herdr agent to answer one message
    herdr_chat_timeout_seconds: int = Field(
        default=600,
        ge=1,
    )
    # How many chat agents may run at once; over this the chat uses the normal model
    herdr_max_agents: int = Field(
        default=5,
        ge=1,
    )
    # The folder with one working folder per conversation. It must be OUTSIDE the repository and the
    # agent's folder, so that Claude cannot see or change the code; "~" is the home folder
    herdr_work_dir: str = "~/duck-herdr-work"
    # Where the Claude agents reach the chat's tools (the MCP server of this agent, mounted at /mcp)
    herdr_mcp_url: str = "http://localhost:8002/mcp"
    # Signs the token that lets a Claude agent call the tools of its own conversation. Must be set
    # (a long random text) for the Herdr route to run
    herdr_mcp_secret: str = ""
    # Where Claude Code keeps its sessions (the folder with `projects/`): the usage of a Claude
    # agent is read from there. Empty = CLAUDE_CONFIG_DIR, else ~/.claude. In Docker it is elsewhere
    herdr_claude_home: str = ""
    # The user the Claude agents and their Herdr run as, when it is not the user of this process
    # (the Docker image: "claude"). Herdr is then called through `sudo -n -u <user>`, and the
    # transcripts, which only that user can read, are read through the helper script. Empty on a
    # developer machine: Herdr and Claude run as the user of this process
    herdr_run_as: str = ""
    # Start Claude with --dangerously-skip-permissions, so that no question about a tool or a file
    # blocks an agent that nobody watches. Only for the image, where Claude runs as its own user
    herdr_claude_skip_permissions: bool = False
    # The most the files attached to one message may weigh in total; over it the normal model answers
    herdr_max_attachment_megabytes: int = Field(
        default=20,
        ge=1,
    )
    # A chat agent that nobody has written to for this long is closed
    herdr_idle_minutes: int = Field(
        default=30,
        ge=1,
    )

    # What the chat tells a user who has no browser extension; set a store link here per deployment
    browser_extension_install_guide: str = "Install the DuckAI browser extension, then reload this page."

    # Catalog ids or model names, comma separated, of the chat models known to read images. Any other counts as text-only
    chat_vision_models: str = ""

    @property
    def chat_vision_model_names(self) -> List[str]:
        return [name.strip() for name in self.chat_vision_models.split(",") if name.strip()]

    @property
    def chat_tool_names(self) -> List[str]:
        return [name.strip() for name in self.chat_tools.split(",") if name.strip()]

    # Embedding
    embedding_provider: str = "openai"
    embedding_model: str = "text-embedding-3-small"
    embedding_base_url: str = ""
    embedding_api_key: str = ""
    embedding_dimension: int = 1536
    embedding_local_model_path: str = ""

    # Shared with the backend and sent as X-API-Key in both directions
    internal_api_key: str = ""

    # Webhook that tells the backend about runs; empty = send nothing, the backend asks instead
    run_webhook_url: str = ""
    run_webhook_heartbeat_seconds: float = Field(
        default=10,
        gt=0,
    )

    # Files: a local folder (testing and development), or the backend storage API
    file_storage_mode: Literal["local", "api"] = "local"
    file_storage_root_path: str = "upload"
    file_storage_api_url: str = "http://localhost:8080"
    file_storage_timeout_seconds: int = 60
    file_storage_max_bytes: int = 52428800

    # Browser service (duckutils-browser): opens a web page in headless Chromium, with its scripts run
    browser_service_url: str = "http://localhost:8003"
    browser_service_api_key: str = ""
    # Longer than the service's own limit, so its answer ("the page took too long") arrives first
    browser_service_timeout_seconds: int = 60

    # Default LLM model
    default_model: str = "claude-3-5-sonnet-20241022"

    # Redis
    redis_url: str = "redis://localhost:6379/0"


@lru_cache
def get_settings() -> Settings:
    """Get cached settings instance"""
    return Settings()
