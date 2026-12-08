# Agent code layout

Follows `utiad-agent`: one folder per agent, one file per node, the work in `services/`.

```
src/agents/pdf_translation/
  agent.py      graph and AgentSpec
  state.py      what the nodes pass on
  steps.py      node names and progress labels
  models.py     input accepted by the agent
  nodes/        one file per node
  prompts/      prompt texts
src/services/pdf_translation/
  file_service.py          download, upload
  document_service.py      extract, rebuild
  translation_service.py   translate
  translation/             pages, single requests, glossary, text checks
  layout/                  read and write PDF pages (use PageReader and PageWriter)
src/services/pdf_to_word/  convert a PDF to Word, in its own process (see pdf-to-word.md)
src/clients/               HTTP calls to other systems, one client per system
src/repositories/          database queries
src/tools/                 tools a model can call (see tools.md)
```

A method starting with `_` is used only inside its class.

## Add an agent

1. Create `src/agents/<name>/` with the files above; add its name to `core/execution.py`.
2. Each node is a function that takes its services and returns the `@tracked_node` coroutine.
3. Build the graph in `agent.py` with `chain(...)`.
4. Add a workflow in `src/workflows/<name>/` and register it in `src/orchestrator/registry.py`.
