# abide for Zed

`.abide` files in Zed: highlighted by abide's own grammar (`../tree-sitter-abide`) — markup, `{…}`
slots and `{#…}` blocks, with every slot, block header and `<script>` read as TypeScript and every
`<style>` as CSS — and every finding `abide check` reports shown on the line as you type, from
`abide lsp`, checking the text in the editor rather than the text on disk.

## Install

In Zed, run **zed: install dev extension** and pick this directory. Zed builds it (it needs Rust
from rustup) and starts the server the first time a `.abide` file opens.

The grammar is fetched by the commit `extension.toml` pins, so a change to it reaches Zed once it
is committed and the pin moves to that commit — `bun run grammar:pin` moves it, and
the gate fails until that is committed too.

## Which `abide` runs

The first of:

1. `lsp.abide.binary` in Zed's settings —
   `{ "lsp": { "abide": { "binary": { "path": "/path/to/abide", "arguments": ["lsp"] } } } }`
2. the project's own, `node_modules/.bin/abide`, run with `bun`
3. `abide` on the `PATH`

The server finds each file's app itself — the nearest package above it, and that package's `src` where it has one — so a monorepo
opened at its root checks every app in it.

## TypeScript files

A `.ts` that imports a `.abide` is typed by what the component takes when TypeScript runs abide's
content mapper, which the project's `tsconfig.json` names (`abide scaffold` writes it). Zed's own
TypeScript servers do not run it, so the extension carries a second server, `abide-typescript`: the
project's TypeScript 7 language server (`node_modules/typescript/bin/tsc --lsp --stdio`, run with `bun`),
started with `runExternalCode`, which is what lets it run a mapper. Use it in place of Zed's own:

```json
{
  "languages": {
    "TypeScript": { "language_servers": ["abide-typescript", "!vtsls", "!typescript-language-server", "..."] },
    "TSX": { "language_servers": ["abide-typescript", "!vtsls", "!typescript-language-server", "..."] }
  }
}
```

It runs the TypeScript abide depends on, and it loads the mapper only from inside the
folder Zed opened — open the app, or the repository whose `node_modules` holds `@abide/abide`.
`lsp.abide-typescript.binary` runs another TypeScript, the way `lsp.abide.binary` does for `abide`.
