/**
 * Common Lisp reader-aware parenthesis scanner.
 *
 * Tracks ( and ) depth while correctly skipping:
 *   - "string" literals (with \ escapes),
 *   - ; line comments,
 *   - #| nesting block comments,
 *   - #\character literals (including #\( and #\) — a paren inside a
 *     character literal must NOT count), and named chars like #\Newline.
 *
 * This is deliberately pragmatic, not a full CL reader: it understands the
 * constructs that actually appear in hand-edited Common Lisp source.
 */

export interface ScanResult {
	/** Final (depth) at end of file; 0 means balanced. */
	depth: number;
	/** 1-based line of the first point where depth went negative, or null. */
	firstNegativeLine: number | null;
	/** Description of an unterminated construct at EOF, or null. */
	unterminated: string | null;
	/** Per-line depth deltas, for diagnostics. */
	lineDepth: Map<number, number>;
}

export function scanParens(src: string): ScanResult {
	let depth = 0;
	let firstNegativeLine: number | null = null;
	let unterminated: string | null = null;
	const lineDepth = new Map<number, number>();

	let line = 1;
	let i = 0;
	let blockCommentNesting = 0;

	const n = src.length;
	while (i < n) {
		const c = src[i];

		if (c === "\n") {
			line++;
			i++;
			continue;
		}

		// Inside a #| nesting block comment.
		if (blockCommentNesting > 0) {
			if (c === "#" && src[i + 1] === "|") {
				blockCommentNesting++;
				i += 2;
			} else if (c === "|" && src[i + 1] === "#") {
				blockCommentNesting--;
				i += 2;
			} else {
				i++;
			}
			continue;
		}

		if (c === ";") {
			// Line comment: skip to end of line.
			while (i < n && src[i] !== "\n") i++;
			continue;
		}

		if (c === "#") {
			const next = src[i + 1];
			if (next === "|") {
				// Nesting block comment.
				blockCommentNesting = 1;
				i += 2;
				continue;
			}
			if (next === "\\") {
				// Character literal: #\(, #\), #\a, or a named char #\Newline.
				i += 2;
				if (i < n && /[A-Za-z]/.test(src[i])) {
					// Named character: skip alphabetic run.
					while (i < n && /[A-Za-z0-9-]/.test(src[i])) i++;
				} else if (i < n) {
					i++; // Single character (may be a paren).
				}
				continue;
			}
			// Other # dispatches (#', #:, #(, #*, #C(, ...) — the paren inside
			// #( ... ) etc. is handled by the normal ( ) counting below.
			i++;
			continue;
		}

		if (c === '"') {
			// String literal with \ escapes.
			const startLine = line;
			i++;
			let closed = false;
			while (i < n) {
				if (src[i] === "\\") {
					i += 2; // Escape: skip next char (may be \n inside... rare).
					continue;
				}
				if (src[i] === '"') {
					i++;
					closed = true;
					break;
				}
				if (src[i] === "\n") line++;
				i++;
			}
			if (!closed) unterminated = `unterminated " string starting at line ${startLine}`;
			continue;
		}

		if (c === "(") {
			depth++;
			lineDepth.set(line, (lineDepth.get(line) ?? 0) + 1);
			i++;
			continue;
		}

		if (c === ")") {
			depth--;
			lineDepth.set(line, (lineDepth.get(line) ?? 0) - 1);
			if (depth < 0 && firstNegativeLine === null) firstNegativeLine = line;
			i++;
			continue;
		}

		i++;
	}

	if (blockCommentNesting > 0) unterminated = "unterminated #| block comment";

	return { depth, firstNegativeLine, unterminated, lineDepth };
}

/**
 * Format a scan result as a human/LLM-readable diagnostic.
 * Returns null when the source is balanced and well-terminated.
 */
export function formatScanProblem(path: string, r: ScanResult): string | null {
	if (r.depth === 0 && r.firstNegativeLine === null && r.unterminated === null) {
		return null;
	}
	const parts: string[] = [`cl-parens: problem in ${path}:`];
	if (r.firstNegativeLine !== null) {
		parts.push(
			`a ) closed more ( than were open — depth first went negative at line ${r.firstNegativeLine} (extra close paren)`,
		);
	}
	if (r.depth > 0) {
		parts.push(`${r.depth} unclosed ( at end of file`);
	} else if (r.depth < 0 && r.firstNegativeLine === null) {
		parts.push(`depth ended at ${r.depth} (extra close paren)`);
	}
	if (r.unterminated) parts.push(r.unterminated);
	return parts.join("; ");
}