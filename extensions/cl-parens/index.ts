/**
 * cl-parens — reader-aware parenthesis checking for Common Lisp development.
 *
 * Intercepts write/edit tool calls targeting *.lisp files and BLOCKS the call
 * when the resulting source is not paren-balanced (or contains an
 * unterminated string / block comment), with a diagnostic naming the line.
 * The scanner is reader-aware: strings, ; comments, #| nesting block
 * comments, and #\character literals (including #\( / #\)) are handled.
 *
 * Rationale: unbalanced parens in hand-edited .lisp files are the most
 * common failure mode in this project — they surface only after a full
 * implementation rebuild, costing a compile cycle each time. Catching them
 * at edit time removes that loop.
 *
 * Also registers a `cl_check_parens` tool for on-demand scanning of any
 * file (e.g. after external edits, or to audit a whole file).
 */

import { readFileSync } from "node:fs";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";

import { scanParens, formatScanProblem } from "./scanner.ts";

const LISP_RE = /\.lisp$/i;

interface EditOp {
	oldText: string;
	newText: string;
}

/** Extract the edit operations from a write or edit tool input, if any. */
function lispTargets(event: {
	toolName: string;
	input: Record<string, unknown>;
}): { path: string; resulting: string } | null {
	const { toolName, input } = event;
	if (toolName !== "write" && toolName !== "edit") return null;

	const path = input.path;
	if (typeof path !== "string" || !LISP_RE.test(path)) return null;

	try {
		if (toolName === "write") {
			const content = input.content;
			if (typeof content !== "string") return null;
			return { path, resulting: content };
		}

		// edit: apply the edits to the on-disk content, in order.
		const current = readFileSync(path, "utf8");
		const raw = input.edits;
		const ops: EditOp[] = [];
		if (Array.isArray(raw)) {
			for (const e of raw) {
				if (
					e &&
					typeof (e as EditOp).oldText === "string" &&
					typeof (e as EditOp).newText === "string"
				) {
					ops.push(e as EditOp);
				}
			}
		}
		// Legacy top-level oldText/newText form.
		if (
			typeof input.oldText === "string" &&
			typeof input.newText === "string"
		) {
			ops.push({ oldText: input.oldText, newText: input.newText });
		}
		if (ops.length === 0) return null;

		let resulting = current;
		for (const op of ops) {
			const idx = resulting.indexOf(op.oldText);
			if (idx < 0) {
				// An edit that cannot be applied will fail on its own terms;
				// don't double-report it as a paren problem.
				return null;
			}
			resulting =
				resulting.slice(0, idx) + op.newText + resulting.slice(idx + op.oldText.length);
		}
		return { path, resulting };
	} catch {
		// Unreadable file (e.g. new file being created via edit): skip.
		return null;
	}
}

export default function (pi: ExtensionAPI) {
	pi.on("tool_call", async (event) => {
		const target = lispTargets(event);
		if (!target) return undefined;

		const problem = formatScanProblem(target.path, scanParens(target.resulting));
		if (problem === null) return undefined;

		return {
			block: true,
			reason:
				`${problem}\n\n` +
				`The edit was NOT applied. Fix the paren balance (or the ` +
				`unterminated construct) and retry. Remember: whitespace between ` +
				`tokens is insignificant, but a single missing/misplaced ) or ` +
				`quietly swallows the rest of the file.`,
		};
	});

	pi.registerTool({
		name: "cl_check_parens",
		label: "CL Paren Check",
		description:
			"Scan a Common Lisp source file for paren balance and unterminated " +
			"strings/block comments, with a reader-aware scanner (handles strings, " +
			"; comments, #| nesting block comments, and #\\character literals). " +
			"Returns a diagnostic, or that the file is balanced.",
		promptSnippet: "Check a .lisp file for paren balance",
		promptGuidelines: [
			"Use cl_check_parens after externally-modified .lisp edits or when a compile fails with 'end of file' READ errors.",
		],
		parameters: Type.Object({
			path: Type.String({ description: "Path to the .lisp file to scan" }),
		}),
		async execute(_toolCallId, params) {
			let src: string;
			try {
				src = readFileSync(params.path, "utf8");
			} catch (err) {
				return {
					content: [
						{ type: "text", text: `Could not read ${params.path}: ${String(err)}` },
					],
					details: { balanced: false, error: true },
				};
			}
			const problem = formatScanProblem(params.path, scanParens(src));
			return {
				content: [
					{
						type: "text",
						text: problem ?? `${params.path}: balanced (depth 0)`,
					},
				],
				details: { balanced: problem === null },
			};
		},
	});
}