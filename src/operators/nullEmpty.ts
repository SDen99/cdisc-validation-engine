/**
 * Null/Empty validation operators
 */

import type { OperatorFn } from '../types';

/**
 * Check if a value is empty (null, undefined, or empty string).
 * Returns true if value IS empty (violation detected).
 *
 * @param value - The value to check
 * @param _expected - Unused (required by OperatorFn signature)
 * @returns true if value is empty (violation)
 */
export const empty: OperatorFn = (value: unknown, _expected?: unknown): boolean => {
	if (value === null || value === undefined) {
		return true;
	}
	if (typeof value === 'string' && value.trim() === '') {
		return true;
	}
	return false;
};

/**
 * Check if a value is non-empty (has a value).
 * Returns true if value is NOT empty (violation detected when expecting empty).
 *
 * @param value - The value to check
 * @param _expected - Unused (required by OperatorFn signature)
 * @returns true if value is non-empty
 */
export const non_empty: OperatorFn = (value: unknown, _expected?: unknown): boolean => {
	return !empty(value, _expected);
};

/**
 * Check if a variable/column exists in the dataset.
 * Returns true if the value is NOT undefined (i.e., the column exists).
 *
 * This is used by CDISC rules like CORE-000012 which check that certain
 * variables should NOT exist in a domain (e.g., AEOCCUR in AE).
 *
 * Note: Unlike `non_empty`, this returns true even for null/empty string values,
 * as long as the column exists in the schema.
 *
 * @param value - The value to check (undefined means column doesn't exist)
 * @param _expected - Unused (required by OperatorFn signature)
 * @returns true if column exists (value is not undefined)
 */
export const exists: OperatorFn = (value: unknown, _expected?: unknown): boolean => {
	return value !== undefined;
};
