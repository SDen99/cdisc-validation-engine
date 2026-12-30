/**
 * Static safety checks for regex patterns coming from imported CDISC rule
 * YAML — `matches_regex`/`not_matches_regex` conditions carry a pattern
 * string with no guarantee it was written carefully. A pattern with nested
 * unbounded quantifiers (the classic `(a+)+` shape) can take exponential
 * time to fail to match, and since these patterns run synchronously on the
 * main thread against every row of a dataset (10^4-10^6 rows is routine for
 * SDTM/ADaM), one bad pattern in an otherwise-ordinary shared rule pack can
 * hang the tab with no timeout and no recovery short of killing it.
 *
 * This is a structural heuristic, not a full NFA-based ReDoS prover — it
 * catches the textbook nested-quantifier shape (the overwhelming majority of
 * real-world catastrophic-backtracking bugs) without pulling in a regex-
 * parsing dependency for a package that otherwise has zero. It will not
 * catch every possible pathological pattern, which is why `matches_regex`
 * (see operators/string.ts) also caps the length of the value it will test
 * against *any* imported pattern — bounding worst-case backtracking cost
 * even for a pattern this heuristic misses.
 */

/** Patterns longer than this are rejected outright: legitimate CDISC field
 *  patterns (dates, coded-value formats, etc.) are well under this, and
 *  longer patterns have combinatorially more ways to be pathological. */
export const MAX_REGEX_PATTERN_LENGTH = 200;

/** Values longer than this are never tested against an imported regex
 *  pattern (see operators/string.ts's matches_regex) — catastrophic
 *  backtracking's cost is exponential in *input* length as well as pattern
 *  structure, so bounding the tested string bounds worst-case runtime even
 *  for a pathological pattern this module's static check didn't catch.
 *  Generous relative to realistic single-cell clinical data values. */
export const MAX_REGEX_TEST_VALUE_LENGTH = 1000;

/**
 * A parenthesized group containing an unbounded quantifier (`+`, `*`, or
 * `{n,}` with no upper bound), itself immediately followed by another
 * unbounded quantifier — e.g. `(a+)+`, `(a*)+`, `(a+)*`, `([a-z]+)*`,
 * `(a{2,})+`. This is the shape behind essentially every well-known
 * catastrophic-backtracking regex.
 */
const NESTED_UNBOUNDED_QUANTIFIER = /\([^()]*[+*][^()]*\)[+*]|\([^()]*\{\d+,\}[^()]*\)[+*]/;

export interface RegexSafetyIssue {
	reason: string;
}

/**
 * Checks a regex pattern string for the specific structural shapes known to
 * cause catastrophic backtracking, and for excessive length. Returns null if
 * the pattern looks safe (which is not a proof of safety — see module
 * comment), or an issue describing why it was rejected.
 */
export function checkRegexSafety(pattern: string): RegexSafetyIssue | null {
	if (pattern.length > MAX_REGEX_PATTERN_LENGTH) {
		return {
			reason: `Pattern is ${pattern.length} characters, exceeding the ${MAX_REGEX_PATTERN_LENGTH}-character safety limit`
		};
	}

	if (NESTED_UNBOUNDED_QUANTIFIER.test(pattern)) {
		return {
			reason:
				'Pattern contains a nested unbounded quantifier (e.g. "(a+)+"), a known catastrophic-backtracking shape that can hang on certain inputs'
		};
	}

	return null;
}
