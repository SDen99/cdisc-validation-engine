import { describe, it, expect } from 'vitest';
import { validateImportedRule } from '../src';

function baseRule(check: unknown) {
	return {
		Core: { Id: 'TEST001' },
		Description: 'Test rule',
		Check: check,
		Outcome: { Message: 'Test message' }
	};
}

describe('validateImportedRule', () => {
	it('accepts a well-formed rule with required fields', () => {
		const result = validateImportedRule(
			baseRule({ name: 'AGE', operator: 'matches_regex', value: '^\\d+$' })
		);
		expect(result.isValid).toBe(true);
		expect(result.issues).toEqual([]);
	});

	it('rejects a rule missing Core.Id', () => {
		const rule = baseRule({ name: 'AGE', operator: 'equal_to', value: 1 });
		delete (rule as Record<string, unknown>).Core;
		const result = validateImportedRule(rule);
		expect(result.isValid).toBe(false);
		expect(result.issues.some((i) => i.field === 'Core.Id')).toBe(true);
	});

	describe('regex safety (ReDoS rejection)', () => {
		it('rejects a rule whose matches_regex pattern is a catastrophic-backtracking shape', () => {
			const result = validateImportedRule(
				baseRule({ name: 'COMMENT', operator: 'matches_regex', value: '^(a+)+$' })
			);
			expect(result.isValid).toBe(false);
			expect(
				result.issues.some(
					(i) => i.level === 'error' && i.message.includes('Unsafe regex pattern rejected')
				)
			).toBe(true);
		});

		it('rejects the same unsafe pattern under not_matches_regex', () => {
			const result = validateImportedRule(
				baseRule({ name: 'COMMENT', operator: 'not_matches_regex', value: '^([a-z]+)*$' })
			);
			expect(result.isValid).toBe(false);
		});

		it('finds an unsafe pattern nested inside an all/any/not composite condition', () => {
			const result = validateImportedRule(
				baseRule({
					all: [
						{ name: 'AGE', operator: 'equal_to', value: 1 },
						{ not: { name: 'COMMENT', operator: 'matches_regex', value: '^(a+)+$' } }
					]
				})
			);
			expect(result.isValid).toBe(false);
			expect(result.issues.some((i) => i.message.includes('Unsafe regex pattern rejected'))).toBe(
				true
			);
		});

		it('accepts a rule with a safe matches_regex pattern', () => {
			const result = validateImportedRule(
				baseRule({ name: 'SUBJID', operator: 'matches_regex', value: '^[A-Z0-9-]+$' })
			);
			expect(result.isValid).toBe(true);
		});
	});

	/**
	 * Regression coverage for a real bug: `evaluateCondition` (ConditionEvaluator.ts)
	 * uses `condition.all.every(...)` / `condition.any.some(...)`, so an empty `all`
	 * array is vacuously true (flags every row as failing) and an empty `any` array
	 * is vacuously false (flags no row as failing) — neither was ever rejected here,
	 * so a malformed imported rule pack silently produced a confidently wrong
	 * validation report instead of an import error.
	 */
	describe('empty all/any composites', () => {
		it('rejects a rule whose Check is an empty "all" list', () => {
			const result = validateImportedRule(baseRule({ all: [] }));
			expect(result.isValid).toBe(false);
			expect(
				result.issues.some((i) => i.level === 'error' && i.message.includes('Empty "all"'))
			).toBe(true);
		});

		it('rejects a rule whose Check is an empty "any" list', () => {
			const result = validateImportedRule(baseRule({ any: [] }));
			expect(result.isValid).toBe(false);
			expect(
				result.issues.some((i) => i.level === 'error' && i.message.includes('Empty "any"'))
			).toBe(true);
		});

		it('finds an empty "any" list nested inside an all/not composite condition', () => {
			const result = validateImportedRule(
				baseRule({
					all: [{ name: 'AGE', operator: 'equal_to', value: 1 }, { not: { any: [] } }]
				})
			);
			expect(result.isValid).toBe(false);
			expect(result.issues.some((i) => i.message.includes('Empty "any"'))).toBe(true);
		});

		it('accepts a rule with a non-empty "all" list', () => {
			const result = validateImportedRule(
				baseRule({ all: [{ name: 'AGE', operator: 'equal_to', value: 1 }] })
			);
			expect(result.isValid).toBe(true);
		});
	});
});
