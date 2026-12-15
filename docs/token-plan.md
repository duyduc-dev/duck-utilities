# Detailed plan: fewer tokens per chat turn, same quality

Everything below is in duckutils-agent (py-agent does it). Nothing changes until you say start.
Each step is one change set: measure, change, compare with the baseline, then you review.

## Goal
- Plain question: about 14.7K input today, target about 6K or less.
- Image turn: today up to 147K, target under 10K.
- Run with tools: each extra round must not resend what it does not need.
- Answers stay as good as today (checked against saved answers).

## Step 0: baseline and measuring (no behaviour change)
- New script scripts/token_report.py: builds the real request like reply_service.answer_with_tools and prints tokens per part for four cases: plain question, browser connected, artifact open, long chat with memory and 10 turns.
- Parts counted: system prompt blocks one by one (identity, thinking_protocol, response_modes, length, output_format, interactive_widgets, communication_style, honesty, high_stakes, context_handling, TOOL_RULES, LEADING_RULES), memory block, artifact block, each tool definition, history, images.
- Log usage per model call (debug) in tool_loop.py: calls per run, input and output tokens, image bytes.
- Make tests/fixtures/token_cases.json: about 20 fixed questions (maths, code, Vietnamese, study, search, file, artifact, browser) and save today's answers as the reference.
- Output: a table in the report, no change to the app.

## Step 1: images (largest win)
- attachment_reader.py _image(): shrink before base64. Longest side 1568 px, about 400 KB, keep PNG for screenshots with text, JPEG about 85 for photos, never upscale. Keep the original in storage for the user.
- Check Pillow is already a dependency; if not, ask before adding it.
- reply_service.to_langchain_messages: send the image block only in the turn it was attached; older turns get a text note [Attached image "name": already seen earlier]. An edited or retried turn keeps the image.
- tool_loop.py and chat_browser.py (model_images): same shrink for pictures made by tools; send them only in the rounds that need them, and not in later turns.
- Set CHAT_VISION_MODELS correctly for the tiers that really read images, so text-only tiers do not get pictures.
- Tests: size limits, small image untouched, old image becomes a note, edit keeps it.

## Step 2: tools per run (reply_service.answer_with_tools, config chat_tools)
- Today about 27 tool definitions go on every call (about 4.3K).
- Give only what fits the run: artifact tools only when the conversation has artifacts or the mode creates them; memory tools only when memory is on; read_attachment only when files are attached; translate_pdf only when a PDF is attached; generate_image and ask_illustrator only in modes that draw; browser tools only when connected (already).
- Always keep the everyday set: web_search, fetch_url, calculator, current_time, ask_user, create_file, screenshot_url.
- Shorten each description to one or two sentences and each parameter description to a few words (src/tools/*, src/tools/browser/chat_browser.py).
- Tests: the tool set for each context; no tool a mode needs disappears.

## Step 3: system prompt (src/agents/chat/prompts/system.py, about 6.3K)
- Cut repeated rules, long examples and explanations of why; keep the rule itself.
- Merge overlapping blocks (response_modes, length, communication_style; honesty_and_accuracy and high_stakes).
- Shorten TOOL_RULES and LEADING_RULES to one line per tool; tool names and parameters are already in the definitions.
- Move mode-only text out of the base prompt: study, code, expert, illustrator, reviewer, artifacts and memory blocks load only when that mode or feature is active (build_system_prompt already takes tool_names; extend it with the mode).
- Keep the browser rules and the install guide only in browser runs (already).
- Review list: every rule removed or merged is listed in the report so you can reject any of them.
- Target: system prompt about 3K.

## Step 4: the proactive "leading" behaviour (cost hidden in the prompt)
- LEADING_RULES tell the model to call subagents, pictures and widgets in the same turn "by default". Each ask_expert or ask_illustrator is a whole extra model call with its own prompt and the question.
- Change the default to: use a subagent only when the question is complex or the user asks for it; plain, short and follow-up questions never trigger one.
- Measure how often subagents run today in the 20 test questions before and after.

## Step 5: tool results and history (tool_loop.py, attachment_reader.py, document.py)
- Cap each tool result before it goes back to the model: page text, search results and file text cut to a limit with a note and an offset to read more (fetch_url, view_page and read_attachment already page; browser_read cap lowered from 30,000 characters).
- In later turns, replace old large tool results by a short note plus the first part; keep the last turn complete.
- Keep the same limit for what the reviewer receives.

## Step 6: reviewer (services/chat/review_service.py)
- Skip it when the answer used no tool and quoted no facts it looked up, and for answers under a higher length.
- Keep it for long answers, maths, and answers built from tool results.
- Send it only the last user question and a short form of tool results (today up to 12K characters of question, 6 earlier turns and full tool results).
- Config switch stays (chat_review_enabled) so it can be turned off.

## Step 7: smaller extras
- Titles: keep the one short call; check it uses the smallest model tier.
- thinking: leave off (CHAT_THINKING_BUDGET_TOKENS is 0); fix the gate so Claude 5 effort works only when wanted.
- Prompt caching: only if the provider supports it (paid Anthropic API); note it in the docs, no code now.

## Quality guardrails
- After every step run the 20 saved questions and compare: same tools called, same language, same structure, no missing rules. A person (you) reads the diff of 5 sample answers per step.
- Existing test suite must pass (the old OCR non-breaking-space test already fails without our changes).
- Any step that makes answers worse is undone by itself; steps are independent.
- Nothing is committed until you approve each step; no git stash, checkout or reset in the shared tree.

## Order and expected savings
- Step 0 first, then 1 (images), 2 (tools), 3 (prompt), 4 (leading), 5, 6, 7.
- Rough savings per plain call: step 2 about 2K to 3K, step 3 about 3K, step 4 saves whole calls, step 1 saves tens of thousands on image turns.
- Report after each step: before and after numbers per case, and the list of removed rules.

## Decisions I need from you
- OK to skip the reviewer for answers without tools or lookups?
- OK to make subagents opt-in for simple questions?
- Which tiers (Duck Max, Pro, Duck, Mini) really read images, so CHAT_VISION_MODELS can be set?
- Is a quality loss of small style details acceptable if it saves a lot of tokens?
