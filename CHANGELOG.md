# Changelog

## [0.1.0] - 2025-12-10

Initial release.

- Blocks `write`/`edit` tool calls on `*.lisp` files that would leave the
  source unparen-balanced or with an unterminated string/block comment.
- Registers the `cl_check_parens` tool for on-demand reader-aware
  scanning of any file.
