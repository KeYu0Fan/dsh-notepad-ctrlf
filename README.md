# dsh-notepad-ctrlf

Find text in the **current conversation** with `Ctrl+F` / `Cmd+F`, including older history that has not been loaded into the Chat view yet.

## Install

```sh
npx @deepseek-ai/dsh plugin --profile web add github:KeYu0Fan/dsh-notepad-ctrlf
```

## Usage

1. Focus the conversation and press `Ctrl+F` (or `Cmd+F` on macOS).
2. Type into the find bar above the composer.
3. Press `Enter` or use the arrow buttons to move between matches; `Shift+Enter` moves backwards.
4. The current match is selected with the browser's native text selection. Clicking outside the find bar clears that selection.
5. Press `Esc` or the close button to close the find bar.

The first non-empty query loads the session's older history before searching, so it can find text outside the currently rendered Chat window. Loading is incremental, yields between pages, and can be cancelled by closing the find bar. A safety cap prevents extremely large histories from growing without bound; when it is reached, the bar says that only loaded content is being searched.

## Scope and behavior

- Searches committed user and assistant conversation rows, including folded process content.
- Uses literal, case-insensitive substring matching.
- Text that the Chat view itself has truncated (for example an oversized context body) is not in the DOM and is therefore not searchable.
- Does not search system prompts, the composer draft, buttons, or text outside the current conversation.
- Does not add session events or change the stored conversation.
- The find bar lives in the conversation's input-dock slot and inherits the host theme.

## Known limitations

- Loading older history adds those pages to the current Chat history window. This is necessary to select text inside the real conversation rather than a detached preview.
- History loading is capped at 100 pages and 3,000 durable events in the loaded window; beyond that, the loaded window is searched and the bar reports partial coverage.
- All matches are counted only up to 50,000; the count is marked with `+` when capped.
- The native selection displays one current match, matching the requested "selection highlight" behavior rather than a custom all-match highlight layer.
- Browser `Ctrl+F` remains available when focus is outside the conversation.

## Package layout

- `client.js` — browser-side zero-build Client module: find bar, history loader, DOM search, native selection.
- `index.js` — no-op Host half required by the bundle row.
- `cordis.patch.yml` — inserts the `notepad-ctrlf` row.
- `locale/*.json` — plugin-manager metadata.
- `docs/DETAIL.md`, `docs/DETAIL.zh.md` — long description for the plugin market.
- `icon.svg` — plugin icon.
