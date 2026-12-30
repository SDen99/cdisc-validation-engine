/**
 * String validation operators
 */

import type { OperatorFn } from '../types';
import { OperatorEvaluationError } from '../types';
import { MAX_REGEX_TEST_VALUE_LENGTH, checkRegexSafety } from '../utils/regexSafety';

/**
 * Check if a value contains a substring.
 * Returns true if value CONTAINS the substring (violation detected).
 *
 * @param value - The value to check
 * @param substring - The substring to search for
 * @returns true if value contains the substring
 */
export const contains: OperatorFn = (value: unknown, substring: unknown): boolean => {
	// Skip null/undefined
	if (value === null || value === undefined) {
		return false;
	}

	const strValue = String(value);
	const strSubstring = String(substring);

	return strValue.includes(strSubstring);
};

/**
 * Check if a value does NOT contain a substring.
 * Returns true if value does NOT contain the substring (violation detected).
 *
 * @param value - The value to check
 * @param substring - The substring to search for
 * @returns true if value does not contain the substring
 */
export const does_not_contain: OperatorFn = (value: unknown, substring: unknown): boolean => {
	// Skip null/undefined - they trivially don't contain anything
	if (value === null || value === undefined) {
		return false;
	}

	return !contains(value, substring);
};

/**
 * Check if a value starts with a prefix.
 * Returns true if value starts with the prefix (violation detected).
 *
 * @param value - The value to check
 * @param prefix - The prefix to check for
 * @returns true if value starts with the prefix
 */
export const starts_with: OperatorFn = (value: unknown, prefix: unknown): boolean => {
	if (value === null || value === undefined) {
		return false;
	}

	const strValue = String(value);
	const strPrefix = String(prefix);

	return strValue.startsWith(strPrefix);
};

/**
 * Check if a value ends with a suffix.
 * Returns true if value ends with the suffix (violation detected).
 *
 * @param value - The value to check
 * @param suffix - The suffix to check for
 * @returns true if value ends with the suffix
 */
export const ends_with: OperatorFn = (value: unknown, suffix: unknown): boolean => {
	if (value === null || value === undefined) {
		return false;
	}

	const strValue = String(value);
	const strSuffix = String(suffix);

	return strValue.endsWith(strSuffix);
};

/**
 * Check if a value matches a regular expression pattern.
 * Returns true if value MATCHES the pattern (violation detected).
 *
 * @param value - The value to check
 * @param pattern - The regex pattern (string or RegExp)
 * @returns true if value matches the pattern
 */
export const matches_regex: OperatorFn = (value: unknown, pattern: unknown): boolean => {
	// Skip null/undefined
	if (value === null || value === undefined) {
		return false;
	}

	// Enforced here — the one place every matches_regex/not_matches_regex evaluation funnels
	// through, regardless of whether the Rule was built via YAML import (which separately runs
	// this same check at import time) or authored directly through the app's Build-check UI
	// (which previously had no equivalent guard at all).
	const patternSource = pattern instanceof RegExp ? pattern.source : String(pattern);
	const safetyIssue = checkRegexSafety(patternSource);
	if (safetyIssue) {
		throw new OperatorEvaluationError(`Unsafe regex pattern rejected: ${safetyIssue.reason}`);
	}

	const strValue = String(value);

	// Bounds worst-case backtracking cost even for a pathological pattern
	// that slipped past the structural check above — catastrophic
	// backtracking is exponential in input length as well as pattern
	// structure, so a short cap keeps any single test fast.
	if (strValue.length > MAX_REGEX_TEST_VALUE_LENGTH) {
		console.warn(
			`matches_regex: value exceeds ${MAX_REGEX_TEST_VALUE_LENGTH} characters, skipping regex test`
		);
		return false;
	}

	try {
		const regex = pattern instanceof RegExp ? pattern : new RegExp(String(pattern));
		return regex.test(strValue);
	} catch {
		throw new OperatorEvaluationError(`Invalid regex pattern: ${String(pattern)}`);
	}
};

/**
 * Check if a value does NOT match a regular expression pattern.
 * Returns true if value does NOT match the pattern (violation detected).
 *
 * @param value - The value to check
 * @param pattern - The regex pattern (string or RegExp)
 * @returns true if value does not match the pattern
 */
export const not_matches_regex: OperatorFn = (value: unknown, pattern: unknown): boolean => {
	// Skip null/undefined - they trivially don't match
	if (value === null || value === undefined) {
		return false;
	}

	return !matches_regex(value, pattern);
};
