/**
 * Utility functions for working with condition trees in validation rules.
 */

import type { ConditionComposite } from '../types';
import { isAllCondition, isAnyCondition, isNotCondition, isSingleCondition } from '../types';

/**
 * Recursively extracts all column names referenced in a condition tree.
 *
 * @param condition - The root condition to analyze
 * @returns A set of all unique column names found in the condition tree
 *
 * @example
 * ```typescript
 * const condition = {
 *   all: [
 *     { name: 'AGE', operator: 'greater_than', value: 18 },
 *     { name: 'SEX', operator: 'is_contained_by', value: ['M', 'F'] }
 *   ]
 * };
 * const columns = extractColumnsFromCondition(condition);
 * // Returns Set(['AGE', 'SEX'])
 * ```
 */
export function extractColumnsFromCondition(condition: ConditionComposite): Set<string> {
	const columns = new Set<string>();

	function traverse(cond: ConditionComposite): void {
		if (isAllCondition(cond)) {
			cond.all.forEach(traverse);
		} else if (isAnyCondition(cond)) {
			cond.any.forEach(traverse);
		} else if (isNotCondition(cond)) {
			traverse(cond.not);
		} else if (isSingleCondition(cond)) {
			columns.add(cond.name);
		}
	}

	traverse(condition);
	return columns;
}
