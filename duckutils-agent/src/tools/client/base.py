"""What the client tools share: send the call to the CLI and give back its result."""

from typing import Callable

from langchain_core.tools import BaseTool

from src.tools.client.broker import ClientToolBroker


class ClientTool(BaseTool):
    broker: ClientToolBroker
    emit: Callable[..., None]

    async def _arun(self, **arguments) -> str:
        # the CLI gets every argument, the defaults filled in
        args = self.args_schema(**arguments).model_dump()
        return await self.broker.call(self.name, args, self.emit)

    def _run(self, **arguments) -> str:
        raise NotImplementedError("use ainvoke")
