"""Workflows endpoint."""

from fastapi import APIRouter

from src.orchestrator.registry import EXECUTIONS

router = APIRouter(tags=["workflows"])


@router.get("/workflows")
async def list_workflows():
    """List available workflows with their step trees and input schema."""
    return [
        {
            "name": w.name,
            "label": w.label,
            "description": w.description,
            "kind": w.kind,
            "requires_llm": w.requires_llm,
            "input_mode": w.input_mode,
            "steps": [s.to_dict() for s in w.steps],
            "input_schema": w.input_model.model_json_schema() if w.input_model else None,
        }
        for w in EXECUTIONS.values()
    ]
