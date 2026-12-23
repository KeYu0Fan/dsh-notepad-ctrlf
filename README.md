# dsh-notepad-ctrlf

Find text in the **current conversation** with `Ctrl+F` / `Cmd+F`, including older history that has not been loaded into the Chat view yet.

## Install

```sh
npx @deepseek-ai/dsh plugin --profile web add github:KeYu0Fan/dsh-notepad-ctrlf
```

## Usage

1. Focus the conversation and press `Ctrl+F` (or `Cmd+F` on macOS).
2. Type a query, then press `Enter` to run it. Once results are shown, `Enter` or the arrow buttons move between matches; `Shift+Enter` moves backwards.
3. The current match is selected with the browser's native text selection. Clicking outside the find bar clears that selection.
4. Use the `Aa` (match case), `ab` (whole word), and `↻` (wrap around) toggles to change how matches are found.
5. Press `Esc` or the close button to close the find bar.

The first query you submit loads the session's older history before searching, so it can find text outside the currently rendered Chat window. Loading is incremental, yields between pages, and closing the find bar stops further pages from loading. A safety cap prevents extremely large histories from growing without bound; when it is reached, the bar says that only loaded content is being searched.

## Scope and behavior

- Searches currently visible text in Chat rows, including user messages, assistant replies, and expanded tool output. Hidden content, thinking/reasoning blocks, system prompts, and disclosure/button labels are skipped.
- Uses literal substring matching, case-insensitive by default. `Aa` makes it case-sensitive; `ab` limits matching to ASCII word boundaries while keeping CJK text searchable as a substring.
- Text that the Chat view itself has truncated (for example an oversized context body) is not in the DOM and is therefore not searchable.
- Does not search the composer draft or text outside the current conversation.
- Does not add session events or change the stored conversation.
- The find bar lives in the conversation's input-dock slot and inherits the host theme.

## Known limitations

- Loading older history adds those pages to the current Chat history window. This is necessary to select text inside the real conversation rather than a detached preview.
- History loading is capped at 100 pages and 3,000 durable events in the loaded window; beyond that, the loaded window is searched and the bar reports partial coverage.
- All matches are counted only up to 50,000; the count is marked with `+` when capped.
- A text node changed in place by an actively streaming response is rescanned when content structure/visibility changes or when the response settles.
- The native selection displays one current match, matching the requested "selection highlight" behavior rather than a custom all-match highlight layer.
- Browser `Ctrl+F` remains available when focus is outside the conversation.

## Package layout

- `client.js` — browser-side zero-build Client module: find bar, history loader, DOM search, native selection.
- `index.js` — no-op Host half required by the bundle row.
- `cordis.patch.yml` — inserts the `notepad-ctrlf` row.
- `locale/*.json` — plugin-manager metadata.
- `docs/DETAIL.md`, `docs/DETAIL.zh.md` — long description for the plugin market.
- `icon.svg` — plugin icon.
