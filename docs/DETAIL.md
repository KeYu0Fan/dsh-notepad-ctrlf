# Notepad Ctrl+F

Find text anywhere in the current conversation with `Ctrl+F` (or `Cmd+F` on macOS), including older messages that are not currently rendered in the Chat window.

## What it does

The first non-empty query starts loading the session's remaining older history. Once the window is complete, the text of the conversation rows is searched literally and case-insensitively. The current hit is shown using the browser's native text selection; matches inside collapsed process rows are revealed before they are selected. The selection is cleared when you click outside the find bar.

- `Enter` moves to the next hit; `Shift+Enter` moves to the previous hit.
- `Esc` closes the find bar.
- The bar shows the current hit and a total count.
- The find bar is mounted through the conversation's input-dock slot and uses the active host theme.

## Scope

The search covers committed human and assistant conversation rows, including process text that the Chat view folds away. It does not search system prompts, the composer draft, buttons, or other application chrome. It does not append or alter session events.

## Limitations

The first search loads older history into the live Chat window so the match can be highlighted in place. Loading is incremental and yields between pages, with a 100-page and 3,000-durable-event safety cap on the loaded window for extremely large sessions; when the cap is reached, the bar says that only loaded content is being searched. The count is capped at 50,000 matches and marked with `+`.

The current hit uses a native selection rather than a custom all-matches overlay. This matches the requested selection-highlight behavior and lets an outside click clear the highlight naturally.
