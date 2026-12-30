/**
 * Schema Validator Tests
 *
 * Tests for column existence validation utilities.
 * Run with: pnpm --filter @sden99/validation-engine test
 */

import { describe, it, expect } from 'vitest';
import { extractColumnsFromCondition } from '../src/utils/conditionUtils';
import { validateRuleSchema, extractDataSchema } from '../src/utils/schemaValidator';
import type { Rule, DataRow, ConditionComposite } from '../src/types';

describe('extractColumnsFromCondition', () => {
	it('should extract column from simple single condition', () => {
		const condition: ConditionComposite = {
			name: 'AGE',
			operator: 'greater_than',
			value: 18
		};

		const columns = extractColumnsFromCondition(condition);

		expect(columns.size).toBe(1);
		expect(columns.has('AGE')).toBe(true);
	});

	it('should extract multiple columns from all condition', () => {
		const condition: ConditionComposite = {
			all: [
				{ name: 'AGE', operator: 'greater_than', value: 18 },
				{ name: 'SEX', operator: 'is_contained_by', value: ['M', 'F'] },
				{ name: 'STUDYID', operator: 'non_empty' }
			]
		};

		const columns = extractColumnsFromCondition(condition);

		expect(columns.size).toBe(3);
		expect(columns.has('AGE')).toBe(true);
		expect(columns.has('SEX')).toBe(true);
		expect(columns.has('STUDYID')).toBe(true);
	});

	it('should extract columns from any condition', () => {
		const condition: ConditionComposite = {
			any: [
				{ name: 'AESTDTC', operator: 'empty' },
				{ name: 'AEENDTC', operator: 'empty' }
			]
		};

		const columns = extractColumnsFromCondition(condition);

		expect(columns.size).toBe(2);
		expect(columns.has('AESTDTC')).toBe(true);
		expect(columns.has('AEENDTC')).toBe(true);
	});

	it('should extract columns from not condition', () => {
		const condition: ConditionComposite = {
			not: {
				name: 'USUBJID',
				operator: 'empty'
			}
		};

		const columns = extractColumnsFromCondition(condition);

		expect(columns.size).toBe(1);
		expect(columns.has('USUBJID')).toBe(true);
	});

	it('should extract columns from nested conditions', () => {
		const condition: ConditionComposite = {
			all: [
				{
					any: [
						{ name: 'AESTDTC', operator: 'empty' },
						{ name: 'AEENDTC', operator: 'empty' }
					]
				},
				{
					not: {
						name: 'AESER',
						operator: 'equal_to',
						value: 'Y'
					}
				},
				{ name: 'AESEV', operator: 'is_contained_by', value: ['MILD', 'MODERATE', 'SEVERE'] }
			]
		};

		const columns = extractColumnsFromCondition(condition);

		expect(columns.size).toBe(4);
		expect(columns.has('AESTDTC')).toBe(true);
		expect(columns.has('AEENDTC')).toBe(true);
		expect(columns.has('AESER')).toBe(true);
		expect(columns.has('AESEV')).toBe(true);
	});

	it('should deduplicate column names', () => {
		const condition: ConditionComposite = {
			all: [
				{ name: 'AGE', operator: 'greater_than', value: 18 },
				{ name: 'AGE', operator: 'less_than', value: 65 }
			]
		};

		const columns = extractColumnsFromCondition(condition);

		expect(columns.size).toBe(1);
		expect(columns.has('AGE')).toBe(true);
	});

	it('should return empty set for condition with no single conditions', () => {
		// Edge case: although unusual, a condition could theoretically have empty arrays
		const condition: ConditionComposite = {
			all: []
		};

		const columns = extractColumnsFromCondition(condition);

		expect(columns.size).toBe(0);
	});
});

describe('extractDataSchema', () => {
	it('should extract schema from non-empty dataset', () => {
		const data: DataRow[] = [
			{ USUBJID: '001', AGE: 30, SEX: 'M' },
			{ USUBJID: '002', AGE: 25, SEX: 'F' }
		];

		const schema = extractDataSchema(data);

		expect(schema.size).toBe(3);
		expect(schema.has('USUBJID')).toBe(true);
		expect(schema.has('AGE')).toBe(true);
		expect(schema.has('SEX')).toBe(true);
	});

	it('should return empty set for empty dataset', () => {
		const data: DataRow[] = [];

		const schema = extractDataSchema(data);

		expect(schema.size).toBe(0);
	});

	it('should handle dataset with single row', () => {
		const data: DataRow[] = [{ STUDYID: 'STUDY001', USUBJID: 'SUBJ001' }];

		const schema = extractDataSchema(data);

		expect(schema.size).toBe(2);
		expect(schema.has('STUDYID')).toBe(true);
		expect(schema.has('USUBJID')).toBe(true);
	});

	it('should extract schema from first row only', () => {
		// Edge case: if rows have different columns (shouldn't happen in practice),
		// we only use the first row
		const data: DataRow[] = [
			{ USUBJID: '001', AGE: 30 },
			{ USUBJID: '002', AGE: 25, NEWCOL: 'X' } // NEWCOL only in second row
		];

		const schema = extractDataSchema(data);

		expect(schema.size).toBe(2);
		expect(schema.has('USUBJID')).toBe(true);
		expect(schema.has('AGE')).toBe(true);
		expect(schema.has('NEWCOL')).toBe(false);
	});
});

describe('validateRuleSchema', () => {
	const createTestRule = (condition: ConditionComposite, ruleId = 'TEST.001'): Rule => ({
		Core: {
			Id: ruleId,
			Version: '1.0',
			Status: 'Draft'
		},
		Description: 'Test rule',
		Sensitivity: 'Record',
		Executability: 'Fully Executable',
		Rule_Type: 'Test',
		Check: condition,
		Outcome: {
			Message: 'Test violation'
		}
	});

	it('should return no errors when all columns exist', () => {
		const rule = createTestRule({
			all: [
				{ name: 'AGE', operator: 'greater_than', value: 18 },
				{ name: 'SEX', operator: 'is_contained_by', value: ['M', 'F'] }
			]
		});
		const schema = new Set(['USUBJID', 'AGE', 'SEX', 'STUDYID']);

		const errors = validateRuleSchema(rule, schema);

		expect(errors).toHaveLength(0);
	});

	it('should return error for single missing column', () => {
		const rule = createTestRule({
			name: 'NONEXISTENT',
			operator: 'empty'
		});
		const schema = new Set(['USUBJID', 'AGE', 'SEX']);

		const errors = validateRuleSchema(rule, schema);

		expect(errors).toHaveLength(1);
		expect(errors[0].ruleId).toBe('TEST.001');
		expect(errors[0].type).toBe('missing_column');
		expect(errors[0].message).toContain('NONEXISTENT');
		expect(errors[0].message).toContain('does not exist');
	});

	it('should return multiple errors for multiple missing columns', () => {
		const rule = createTestRule({
			all: [
				{ name: 'MISSING1', operator: 'empty' },
				{ name: 'MISSING2', operator: 'non_empty' },
				{ name: 'AGE', operator: 'greater_than', value: 18 } // This one exists
			]
		});
		const schema = new Set(['USUBJID', 'AGE', 'SEX']);

		const errors = validateRuleSchema(rule, schema);

		expect(errors).toHaveLength(2);
		expect(errors[0].message).toContain('MISSING1');
		expect(errors[1].message).toContain('MISSING2');
		expect(errors.every((e) => e.type === 'missing_column')).toBe(true);
		expect(errors.every((e) => e.ruleId === 'TEST.001')).toBe(true);
	});

	it('should validate against empty schema', () => {
		const rule = createTestRule({
			name: 'USUBJID',
			operator: 'non_empty'
		});
		const schema = new Set<string>([]);

		const errors = validateRuleSchema(rule, schema);

		expect(errors).toHaveLength(1);
		expect(errors[0].message).toContain('USUBJID');
	});

	it('should handle nested conditions correctly', () => {
		const rule = createTestRule({
			all: [
				{
					any: [
						{ name: 'VALID1', operator: 'empty' },
						{ name: 'MISSING1', operator: 'empty' }
					]
				},
				{
					not: {
						name: 'MISSING2',
						operator: 'equal_to',
						value: 'Y'
					}
				}
			]
		});
		const schema = new Set(['USUBJID', 'VALID1']);

		const errors = validateRuleSchema(rule, schema);

		expect(errors).toHaveLength(2);
		const errorColumns = errors.map((e) => {
			const match = e.message.match(/column "(\w+)"/);
			return match ? match[1] : '';
		});
		expect(errorColumns).toContain('MISSING1');
		expect(errorColumns).toContain('MISSING2');
	});

	it('should deduplicate errors for repeated column references', () => {
		// If a rule references the same missing column twice, we should only report it once
		const rule = createTestRule({
			all: [
				{ name: 'MISSING', operator: 'greater_than', value: 0 },
				{ name: 'MISSING', operator: 'less_than', value: 100 }
			]
		});
		const schema = new Set(['USUBJID']);

		const errors = validateRuleSchema(rule, schema);

		// Should only have one error since we extract unique columns first
		expect(errors).toHaveLength(1);
		expect(errors[0].message).toContain('MISSING');
	});

	it('should include rule ID in errors', () => {
		const rule = createTestRule(
			{
				name: 'BADCOL',
				operator: 'empty'
			},
			'CUSTOM.RULE.ID'
		);
		const schema = new Set(['USUBJID']);

		const errors = validateRuleSchema(rule, schema);

		expect(errors).toHaveLength(1);
		expect(errors[0].ruleId).toBe('CUSTOM.RULE.ID');
	});
});
