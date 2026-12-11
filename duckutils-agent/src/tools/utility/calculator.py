"""The tool a model calls for exact arithmetic."""

import ast
import operator

from langchain_core.tools import BaseTool
from pydantic import BaseModel, Field

from src.tools.registry import register

_MAX_EXPRESSION_LENGTH = 200
_MAX_EXPONENT = 1000
_BINARY = {
    ast.Add: operator.add,
    ast.Sub: operator.sub,
    ast.Mult: operator.mul,
    ast.Div: operator.truediv,
    ast.FloorDiv: operator.floordiv,
    ast.Mod: operator.mod,
    ast.Pow: operator.pow,
}
_UNARY = {
    ast.UAdd: operator.pos,
    ast.USub: operator.neg,
}


def _evaluate(node: ast.AST) -> int | float:
    """Numbers and arithmetic operators only: nothing in the expression can run code."""
    if isinstance(node, ast.Constant) and type(node.value) in (int, float):
        return node.value

    if isinstance(node, ast.UnaryOp) and type(node.op) in _UNARY:
        return _UNARY[type(node.op)](_evaluate(node.operand))

    if isinstance(node, ast.BinOp) and type(node.op) in _BINARY:
        left = _evaluate(node.left)
        right = _evaluate(node.right)

        # a huge power would keep the server busy
        if isinstance(node.op, ast.Pow) and abs(right) > _MAX_EXPONENT:
            raise ValueError(f"the exponent must be at most {_MAX_EXPONENT}")

        return _BINARY[type(node.op)](left, right)

    raise ValueError("only numbers and + - * / // % ** ( ) are allowed")


class CalculatorInput(BaseModel):
    expression: str = Field(
        min_length=1,
        max_length=_MAX_EXPRESSION_LENGTH,
        description="Arithmetic expression, e.g. '2340000 * 18 / 100'",
    )


class CalculatorTool(BaseTool):
    name: str = "calculator"
    description: str = (
        "Calculate an arithmetic expression exactly. Supports + - * / // % ** and parentheses."
    )
    args_schema: type[BaseModel] = CalculatorInput

    async def _arun(self, expression: str) -> str:
        try:
            result = _evaluate(ast.parse(expression.strip(), mode="eval").body)
        except ZeroDivisionError:
            return "Error: division by zero."
        except (SyntaxError, ValueError, OverflowError) as exc:
            return f"Error: {exc}"

        return str(result)

    def _run(self, expression: str) -> str:
        raise NotImplementedError("use ainvoke")


register(CalculatorTool())
