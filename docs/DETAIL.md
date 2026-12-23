# Notepad Ctrl+F

Find text anywhere in the current conversation with `Ctrl+F` (or `Cmd+F` on macOS), including older messages that are not currently rendered in the Chat window.

## What it does

The first submitted query starts loading the session's remaining older history. Once the window is complete, currently visible text in the conversation rows is searched literally. The current hit is shown using the browser's native text selection. The selection is cleared when you click outside the find bar.

- Type a query and press `Enter` to run it. After results are shown, `Enter` moves to the next hit and `Shift+Enter` moves to the previous hit.
- `Aa` toggles case-sensitive matching, `ab` toggles whole-word matching (ASCII word boundaries, CJK-safe), and `↻` toggles wrapping between the first and last hit.
- `Esc` closes the find bar.
- The bar shows the current hit and a total count.
- The find bar is mounted through the conversation's input-dock slot and uses the active host theme.

## Scope

The search covers text that is currently visible in Chat rows, including user messages, assistant replies, and expanded tool output. Hidden content, thinking/reasoning blocks, system prompts, and disclosure/button labels are skipped. It does not search the composer draft or other application chrome. It does not append or alter session events.

## Limitations

The first search loads older history into the live Chat window so the match can be highlighted in place. Loading is incremental and yields between pages, with a 100-page and 3,000-durable-event safety cap on the loaded window for extremely large sessions; when the cap is reached, the bar says that only loaded content is being searched. The count is capped at 50,000 matches and marked with `+`.

The current hit uses a native selection rather than a custom all-matches overlay. This matches the requested selection-highlight behavior and lets an outside click clear the highlight naturally. Counts are refreshed when chat structure or visibility changes; a text node changed in place by an actively streaming response is rescanned when the response settles or the structure changes.
