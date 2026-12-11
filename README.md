# pi-cl-parens

Reader-aware parenthesis checking for Common Lisp development in
[pi](https://github.com/badlogic/pi-mono).

## What it does

- **Blocks bad edits.** Intercepts `write`/`edit` tool calls targeting
  `*.lisp` files and blocks the call when the resulting source is not
  paren-balanced, or contains an unterminated string or block comment,
  with a diagnostic naming the line. Unbalanced parens in hand-edited
  `.lisp` files surface only after a full compile cycle; this catches
  them at edit time.
- **`cl_check_parens` tool.** An on-demand tool for scanning any file
  (e.g. after external edits, or to audit a whole file). Returns a
  diagnostic, or that the file is balanced.

The scanner is reader-aware — it correctly skips:

- `"string"` literals (with `\` escapes),
- `;` line comments,
- `#|` nesting block comments,
- `#\character` literals (including `#(` and `#)` — a paren inside a
  character literal does not count), and named chars like `#\Newline`.

It is deliberately pragmatic, not a full CL reader: it understands the
constructs that actually appear in hand-edited Common Lisp source.

## Install

```bash
pi install git:github.com/blindglobe/pi-cl-parens@v0.1.0
```

Or try it for one invocation without adding it to settings:

```bash
pi -e git:github.com/blindglobe/pi-cl-parens
```

Or from a local checkout while developing:

```bash
pi install ./pi-cl-parens
```

## Security note

Extensions run with your full system permissions and can execute
arbitrary code. Review the source before installing.

## Layout

```text
pi-cl-parens/
├── package.json
├── README.md
├── CHANGELOG.md
└── extensions/
    └── cl-parens/
        ├── index.ts      # entry point (event interception + tool)
        └── scanner.ts    # reader-aware paren scanner
```

Companion packages: [pi-cl-package-lint](https://github.com/blindglobe/pi-cl-package-lint) (portability rules),
[pi-cl-reload](https://github.com/blindglobe/pi-cl-reload) (one-shot compile check),
[pi-cl-repl](https://github.com/blindglobe/pi-cl-repl) (persistent session),
[pi-cl-test-matrix](https://github.com/blindglobe/pi-cl-test-matrix) (multi-implementation tests).
The two gates are complementary: cl-parens catches structural damage,
cl-package-lint catches portability regressions.

## License

MIT
