from pydantic import BaseModel, ValidationError

from src.core.exceptions import InvalidPayloadError


def validate_payload(name: str, model: type[BaseModel] | None, payload: dict) -> dict:
    """Shared request validation for agents and workflows."""
    if model is None:
        return payload
    try:
        return model.model_validate(payload).model_dump()
    except ValidationError as exc:
        problems = "; ".join(
            f"{'.'.join(str(x) for x in e['loc']) or 'payload'}: {e['msg']}" for e in exc.errors()
        )
        raise InvalidPayloadError(f"Invalid payload for '{name}': {problems}") from None
