/**
 * CDISC Rule Normalizer
 *
 * Normalizes imported CDISC rules to work with our validation engine:
 * 1. Adds default values for optional fields (Executability)
 * 2. Expands `--` wildcard variables to domain-specific names
 * 3. Converts field names from CDISC format to internal format
 */

import type { Rule, ConditionComposite, SingleCondition } from '../types';
import { isSingleCondition, isAllCondition, isAnyCondition, isNotCondition } from '../types';
import { cdiscToInternal } from './yamlFieldMapper';

/**
 * Normalize a raw CDISC rule object into our internal Rule format.
 * Applies field mapping, default values, and validates structure.
 *
 * @param rawRule - The raw rule object from CDISC YAML/JSON
 * @returns Normalized Rule object
 */
export function normalizeRule(rawRule: unknown): Rule {
	// First apply field name mapping (spaces → underscores)
	const mapped = cdiscToInternal<Record<string, unknown>>(rawRule);

	// Add default Executability if missing
	if (!mapped.Executability) {
		mapped.Executability = 'Fully Executable';
	}

	// Ensure Core exists with required fields
	if (!mapped.Core || typeof mapped.Core !== 'object') {
		throw new Error('Rule must have a Core section with Id, Version, and Status');
	}

	const core = mapped.Core as Record<string, unknown>;
	if (!core.Status) {
		core.Status = 'Draft';
	}

	return mapped as unknown as Rule;
}

/**
 * Expand `--` wildcard variable names to domain-specific names.
 *
 * CDISC rules use `--VARNAME` as a placeholder where `--` gets replaced
 * with the domain prefix (e.g., `--CAT` becomes `AECAT` for the AE domain).
 *
 * @param rule - The rule to expand wildcards in
 * @param domain - The domain prefix (e.g., "AE", "DM", "LB")
 * @returns New rule with expanded variable names
 */
export function expandWildcards(rule: Rule, domain: string): Rule {
	// Deep clone the rule to avoid mutation
	const expanded = JSON.parse(JSON.stringify(rule)) as Rule;

	// Expand Check conditions
	expanded.Check = expandConditionWildcards(expanded.Check, domain);

	// Expand Target_Variable if present
	if (expanded.Target_Variable) {
		expanded.Target_Variable = expandVariableName(expanded.Target_Variable, domain);
	}

	// Expand Output_Variables if present
	if (expanded.Outcome.Output_Variables) {
		expanded.Outcome.Output_Variables = expanded.Outcome.Output_Variables.map((v) =>
			expandVariableName(v, domain)
		);
	}

	// Expand message placeholders
	expanded.Outcome.Message = expandMessageWildcards(expanded.Outcome.Message, domain);

	return expanded;
}

/**
 * Expand wildcards in a condition tree.
 */
function expandConditionWildcards(
	condition: ConditionComposite,
	domain: string
): ConditionComposite {
	if (isSingleCondition(condition)) {
		const expanded: SingleCondition = {
			name: expandVariableName(condition.name, domain),
			operator: condition.operator
		};

		// Also expand value if it's a variable reference (starts with --)
		if (condition.value !== undefined) {
			if (typeof condition.value === 'string' && condition.value.startsWith('--')) {
				// Mark as a column reference so evaluator can resolve it from the row
				expanded.value = { $column: expandVariableName(condition.value, domain) };
			} else {
				expanded.value = condition.value;
			}
		}

		return expanded;
	}

	if (isAllCondition(condition)) {
		return {
			all: condition.all.map((c) => expandConditionWildcards(c, domain))
		};
	}

	if (isAnyCondition(condition)) {
		return {
			any: condition.any.map((c) => expandConditionWildcards(c, domain))
		};
	}

	if (isNotCondition(condition)) {
		return {
			not: expandConditionWildcards(condition.not, domain)
		};
	}

	return condition;
}

/**
 * Expand a single variable name.
 * `--VARNAME` becomes `{DOMAIN}VARNAME`
 */
function expandVariableName(name: string, domain: string): string {
	if (name.startsWith('--')) {
		return domain + name.slice(2);
	}
	return name;
}

/**
 * Expand wildcards in error messages.
 * Replaces `--VARNAME` with `{DOMAIN}VARNAME` in message text.
 */
function expandMessageWildcards(message: string, domain: string): string {
	// Replace all occurrences of --VARNAME with DOMAINVARNAME
	return message.replace(/--([A-Z_][A-Z0-9_]*)/g, (_, varPart) => domain + varPart);
}

/**
 * Check if a rule contains wildcard variables that need expansion.
 */
export function hasWildcards(rule: Rule): boolean {
	const ruleStr = JSON.stringify(rule);
	return /--[A-Z_]/.test(ruleStr);
}

/**
 * Normalize and optionally expand wildcards in a batch of rules.
 *
 * @param rawRules - Array of raw rule objects
 * @param domain - Optional domain for wildcard expansion
 * @returns Array of normalized (and optionally expanded) rules
 */
export function normalizeRules(rawRules: unknown[], domain?: string): Rule[] {
	return rawRules.map((raw) => {
		let rule = normalizeRule(raw);

		if (domain && hasWildcards(rule)) {
			rule = expandWildcards(rule, domain);
		}

		return rule;
	});
}
