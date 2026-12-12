"""Custom exceptions for the application"""

from typing import Any, Dict, Optional


class AppError(Exception):
    """Base application error"""

    def __init__(
        self,
        message: str,
        status_code: int = 500,
        code: str = "INTERNAL_ERROR",
        details: Optional[Dict[str, Any]] = None,
    ):
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.code = code
        self.details = details or {}


class ValidationError(AppError):
    """Validation error"""

    def __init__(
        self,
        message: str = "Validation failed",
        details: Optional[Dict[str, Any]] = None,
    ):
        super().__init__(
            message=message,
            status_code=400,
            code="VALIDATION_ERROR",
            details=details,
        )


class NotFoundError(AppError):
    """Resource not found error"""

    def __init__(
        self,
        message: str = "Resource not found",
        resource_type: str = "Resource",
        resource_id: str = "",
    ):
        details = {"resource_type": resource_type}
        if resource_id:
            details["resource_id"] = resource_id
        super().__init__(
            message=message,
            status_code=404,
            code="NOT_FOUND",
            details=details,
        )


class UnauthorizedError(AppError):
    """Unauthorized error"""

    def __init__(
        self,
        message: str = "Unauthorized",
    ):
        super().__init__(
            message=message,
            status_code=401,
            code="UNAUTHORIZED",
        )


class ForbiddenError(AppError):
    """Forbidden error"""

    def __init__(
        self,
        message: str = "Forbidden",
    ):
        super().__init__(
            message=message,
            status_code=403,
            code="FORBIDDEN",
        )


class ConflictError(AppError):
    """Conflict error"""

    def __init__(
        self,
        message: str = "Resource conflict",
        details: Optional[Dict[str, Any]] = None,
    ):
        super().__init__(
            message=message,
            status_code=409,
            code="CONFLICT",
            details=details,
        )


class ExternalServiceError(AppError):
    """External service error"""

    def __init__(
        self,
        message: str = "External service error",
        service: str = "",
        details: Optional[Dict[str, Any]] = None,
    ):
        if details is None:
            details = {}
        if service:
            details["service"] = service
        super().__init__(
            message=message,
            status_code=502,
            code="EXTERNAL_SERVICE_ERROR",
            details=details,
        )


class RateLimitError(AppError):
    """Rate limit error"""

    def __init__(
        self,
        message: str = "Rate limit exceeded",
        retry_after: int = 60,
    ):
        super().__init__(
            message=message,
            status_code=429,
            code="RATE_LIMIT_EXCEEDED",
            details={"retry_after": retry_after},
        )


class UnknownWorkflowError(AppError):
    status_code = 400
    code = "UNKNOWN_WORKFLOW"


class InvalidPayloadError(AppError):
    """The `payload` of a request does not match the input model of the chosen workflow."""

    status_code = 422
    code = "INVALID_PAYLOAD"


class UnknownIntentError(AppError):
    status_code = 422
    code = "UNKNOWN_INTENT"


class ModelNotAvailableError(AppError):
    status_code = 400
    code = "MODEL_NOT_AVAILABLE"


class NoModelConfiguredError(AppError):
    status_code = 503
    code = "NO_MODEL_CONFIGURED"


class UnsupportedProviderError(AppError):
    status_code = 503
    code = "UNSUPPORTED_PROVIDER"


class LlmCredentialConfigurationError(AppError):
    status_code = 503
    code = "LLM_CREDENTIAL_CONFIGURATION_ERROR"


class RunInProgressError(AppError):
    status_code = 409
    code = "RUN_IN_PROGRESS"


class RunQueueFullError(AppError):
    status_code = 429
    code = "RUN_QUEUE_FULL"


class ToolNotFoundError(AppError):
    status_code = 500
    code = "TOOL_NOT_FOUND"


class ToolFailedError(Exception):
    """A tool that did not work, with a message for the model only: it is never logged."""
