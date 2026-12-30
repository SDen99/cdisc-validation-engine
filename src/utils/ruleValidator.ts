/**
 * Rule Validator
 *
 * Validates imported rules for required fields and operator support.
 * Used during YAML/JSON rule import to catch issues early.
 */

import type { ConditionComposite } from '../types';
import { isAllCondition, isAnyCondition, isNotCondition, isSingleCondition } from '../types';
import { hasOperator } from '../operators';
import { checkRegexSafety } from './regexSafety';

/**
 * An issue found during rule import validation.
 */
export interface RuleImportIssue {
	/** 'error' = rule cannot be used, 'warning' = rule usable but limited */
	level: 'error' | 'warning';
	/** Which field or aspect has the issue */
	field: string;
	/** Human-readable description */
	message: string;
}

/**
 * Result of validating an imported rule.
 */
export interface RuleValidationResult {
	/** Whether the rule is valid enough to use */
	isValid: boolean;
	/** All issues found */
	issues: RuleImportIssue[];
	/** Operators used in the rule that we don't support */
	unsupportedOperators: string[];
}

/**
 * Validate an imported rule for required fields and operator support.
 *
 * Rules with missing required fields are invalid.
 * Rules with unsupported operators are valid but marked as 'Partially Executable'.
 */
export function validateImportedRule(rule: unknown): RuleValidationResult {
	const issues: RuleImportIssue[] = [];
	const unsupportedOperators: string[] = [];

	// Check it's an object
	if (!rule || typeof rule !== 'object') {
		return {
			isValid: false,
			issues: [{ level: 'error', field: 'root', message: 'Rule must be an object' }],
			unsupportedOperators: []
		};
	}

	const r = rule as Record<string, unknown>;

	// Required: Core.Id
	if (!r.Core || typeof r.Core !== 'object' || !(r.Core as Record<string, unknown>).Id) {
		issues.push({
			level: 'error',
			field: 'Core.Id',
			message: 'Missing required field Core.Id'
		});
	}

	// Required: Description
	if (!r.Description || typeof r.Description !== 'string') {
		issues.push({
			level: 'error',
			field: 'Description',
			message: 'Missing required field Description'
		});
	}

	// Required: Check
	if (!r.Check || typeof r.Check !== 'object') {
		issues.push({
			level: 'error',
			field: 'Check',
			message: 'Missing required field Check (condition tree)'
		});
	} else {
		// Walk condition tree and check operator support
		collectUnsupportedOperators(r.Check as ConditionComposite, unsupportedOperators);
		// Walk condition tree and reject unsafe matches_regex/not_matches_regex patterns
		collectUnsafeRegexIssues(r.Check as ConditionComposite, issues);
		// Walk condition tree and reject empty all/any composites
		collectEmptyCompositeIssues(r.Check as ConditionComposite, issues);
	}

	// Required: Outcome.Message
	if (
		!r.Outcome ||
		typeof r.Outcome !== 'object' ||
		!(r.Outcome as Record<string, unknown>).Message
	) {
		issues.push({
			level: 'error',
			field: 'Outcome.Message',
			message: 'Missing required field Outcome.Message'
		});
	}

	// Add warnings for unsupported operators
	if (unsupportedOperators.length > 0) {
		issues.push({
			level: 'warning',
			field: 'Check',
			message: `Unsupported operators: ${unsupportedOperators.join(', ')}`
		});
	}

	const hasErrors = issues.some((i) => i.level === 'error');

	return {
		isValid: !hasErrors,
		issues,
		unsupportedOperators
	};
}

/**
 * Recursively walk a condition tree and collect unsupported operator names.
 */
function collectUnsupportedOperators(condition: ConditionComposite, unsupported: string[]): void {
	if (isAllCondition(condition)) {
		for (const child of condition.all) {
			collectUnsupportedOperators(child, unsupported);
		}
		return;
	}

	if (isAnyCondition(condition)) {
		for (const child of condition.any) {
			collectUnsupportedOperators(child, unsupported);
		}
		return;
	}

	if (isNotCondition(condition)) {
		collectUnsupportedOperators(condition.not, unsupported);
		return;
	}

	if (isSingleCondition(condition)) {
		if (!hasOperator(condition.operator) && !unsupported.includes(condition.operator)) {
			unsupported.push(condition.operator);
		}
	}
}

/**
 * Recursively walk a condition tree and reject any matches_regex/
 * not_matches_regex pattern that looks unsafe (see regexSafety.ts) —
 * these run once per dataset row on the main thread, so a single bad
 * pattern in an otherwise-ordinary imported rule pack can hang the tab.
 */
function collectUnsafeRegexIssues(condition: ConditionComposite, issues: RuleImportIssue[]): void {
	if (isAllCondition(condition)) {
		for (const child of condition.all) {
			collectUnsafeRegexIssues(child, issues);
		}
		return;
	}

	if (isAnyCondition(condition)) {
		for (const child of condition.any) {
			collectUnsafeRegexIssues(child, issues);
		}
		return;
	}

	if (isNotCondition(condition)) {
		collectUnsafeRegexIssues(condition.not, issues);
		return;
	}

	if (
		isSingleCondition(condition) &&
		(condition.operator === 'matches_regex' || condition.operator === 'not_matches_regex') &&
		typeof condition.value === 'string'
	) {
		const unsafe = checkRegexSafety(condition.value);
		if (unsafe) {
			issues.push({
				level: 'error',
				field: `Check (${condition.operator} on "${condition.name}")`,
				message: `Unsafe regex pattern rejected: ${unsafe.reason}`
			});
		}
	}
}

/**
 * Recursively walk a condition tree and reject empty `all`/`any` composites.
 * At evaluation time, `[].every(...)` is vacuously true and `[].some(...)` is
 * vacuously false (see ConditionEvaluator.evaluateCondition) - an empty
 * `{all: []}` silently flags every row as failing, and an empty `{any: []}`
 * silently flags none, with no error surfaced anywhere. Catching this at
 * import time (rather than letting the rule run and produce a confidently
 * wrong result) is far cheaper than debugging a validation report that's
 * either 100% failures or suspiciously all-clean.
 */
function collectEmptyCompositeIssues(
	condition: ConditionComposite,
	issues: RuleImportIssue[]
): void {
	if (isAllCondition(condition)) {
		if (condition.all.length === 0) {
			issues.push({
				level: 'error',
				field: 'Check',
				message: 'Empty "all" condition list — this would vacuously flag every row as failing'
			});
			return;
		}
		for (const child of condition.all) {
			collectEmptyCompositeIssues(child, issues);
		}
		return;
	}

	if (isAnyCondition(condition)) {
		if (condition.any.length === 0) {
			issues.push({
				level: 'error',
				field: 'Check',
				message: 'Empty "any" condition list — this would vacuously flag no rows as failing'
			});
			return;
		}
		for (const child of condition.any) {
			collectEmptyCompositeIssues(child, issues);
		}
		return;
	}

	if (isNotCondition(condition)) {
		collectEmptyCompositeIssues(condition.not, issues);
	}
}
