"""The Claude agents of the chat, for the admin page."""

from fastapi import APIRouter, Depends, HTTPException

from src.api.deps import get_herdr_chat_service
from src.api.schemas import ClaudeAgentList
from src.clients.herdr_client import HerdrError
from src.core.config import get_settings
from src.services.chat.herdr_chat_service import AgentBusy, AgentNotFound, HerdrChatService

router = APIRouter(tags=["claude-agents"])


@router.get("/claude-agents", response_model=ClaudeAgentList)
async def list_claude_agents(service: HerdrChatService = Depends(get_herdr_chat_service)):
    """The running chat agents. enabled is false when herdr cannot be used."""
    settings = get_settings()
    agents = await service.list_agents()

    return ClaudeAgentList(
        enabled=agents is not None,
        max_agents=settings.herdr_max_agents,
        idle_minutes=settings.herdr_idle_minutes,
        agents=agents or [],
    )


@router.delete("/claude-agents/{name}", status_code=204)
async def stop_claude_agent(
    name: str,
    service: HerdrChatService = Depends(get_herdr_chat_service),
):
    """Close the tab of one chat agent."""
    try:
        await service.stop_agent(name)
    except ValueError:
        raise HTTPException(status_code=400, detail="Not a chat agent") from None
    except AgentNotFound:
        raise HTTPException(status_code=404, detail="Agent not found") from None
    except AgentBusy:
        raise HTTPException(status_code=409, detail="The agent is answering a message") from None
    except HerdrError:
        raise HTTPException(status_code=503, detail="Herdr is not available") from None
