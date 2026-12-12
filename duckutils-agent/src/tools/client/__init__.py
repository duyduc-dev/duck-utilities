"""Tools that run on the caller's machine (CLI coding mode): the agent only asks for them.

Nothing here reads a file or runs a command. Each tool sends a `client_tool_call` event and waits
for the CLI's result, which arrives through POST /chat/conversations/{run_id}/tool-results.
They are built for each run and are not in the registry.
"""
