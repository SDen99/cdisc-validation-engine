/**
 * Schema validation utilities for checking column existence in validation rules.
 */

import type { Rule, DataRow, ValidationEngineError } from '../types';
import { extractColumnsFromCondition } from './conditionUtils';

/**
 * Validates that all columns referenced in a rule exist in the dataset schema.
 * Returns errors for missing columns.
 *
 * @param rule - The validation rule to check
 * @param dataSchema - Set of available column names in the dataset
 * @returns Array of ValidationEngineError objects for any missing columns
 *
 * @example
 * ```typescript
 * const rule: Rule = {
 *   Core: { Id: 'TEST.001', Version: '1.0', Status: 'Draft' },
 *   Check: { name: 'NONEXISTENT', operator: 'empty' },
 *   // ... other required fields
 * };
 * const schema = new Set(['USUBJID', 'AGE', 'SEX']);
 * const errors = validateRuleSchema(rule, schema);
 * // Returns [{ ruleId: 'TEST.001', type: 'missing_column', message: '...' }]
 * ```
 */
export function validateRuleSchema(rule: Rule, dataSchema: Set<string>): ValidationEngineError[] {
	const errors: ValidationEngineError[] = [];
	const columnsInRule = extractColumnsFromCondition(rule.Check);

	for (const col of columnsInRule) {
		if (!dataSchema.has(col)) {
			errors.push({
				ruleId: rule.Core.Id,
				type: 'missing_column',
				message: `Rule references unknown column "${col}" which does not exist in the dataset`
			});
		}
	}

	return errors;
}

/**
 * Extracts dataset schema (column names) from first data row.
 * Returns empty set if data is empty.
 *
 * @param data - Array of data rows
 * @returns Set of column names found in the first row
 *
 * @example
 * ```typescript
 * const data = [
 *   { USUBJID: '001', AGE: 30, SEX: 'M' },
 *   { USUBJID: '002', AGE: 25, SEX: 'F' }
 * ];
 * const schema = extractDataSchema(data);
 * // Returns Set(['USUBJID', 'AGE', 'SEX'])
 * ```
 */
export function extractDataSchema(data: DataRow[]): Set<string> {
	if (data.length === 0) return new Set();
	return new Set(Object.keys(data[0]));
}
