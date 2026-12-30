/**
 * Rule Generator Tests
 *
 * Tests for Phase 3 rule generators:
 * - Length rules
 * - Type rules
 * - Required variable rules
 */

import { describe, it, expect } from 'vitest';
import {
	generateLengthRules,
	generateTypeRules,
	generateRequiredRules,
	generateRulesFromDefine,
	convertDefineVariables,
	validate,
	type DefineVariableForValidation
} from '../src';

describe('Rule Generators', () => {
	describe('generateLengthRules', () => {
		it('should generate length rules for variables with length defined', () => {
			const variables: DefineVariableForValidation[] = [
				{ name: 'USUBJID', dataType: 'text', length: 20 },
				{ name: 'SEX', dataType: 'text', length: 1 },
				{ name: 'AGE', dataType: 'integer' } // No length
			];

			const rules = generateLengthRules(variables, 'ADSL');

			expect(rules).toHaveLength(2);
			expect(rules[0].Core.Id).toBe('AUTO.LENGTH.ADSL.USUBJID');
			expect(rules[0].Check).toEqual({
				name: 'USUBJID',
				operator: 'longer_than',
				value: 20
			});
			expect(rules[1].Core.Id).toBe('AUTO.LENGTH.ADSL.SEX');
		});

		it('should skip variables without length', () => {
			const variables: DefineVariableForValidation[] = [
				{ name: 'USUBJID', dataType: 'text' },
				{ name: 'SEX', dataType: 'text', length: 0 },
				{ name: 'AGE', dataType: 'integer', length: -1 }
			];

			const rules = generateLengthRules(variables, 'ADSL');
			expect(rules).toHaveLength(0);
		});

		it('should detect length violations when validating', () => {
			const variables: DefineVariableForValidation[] = [
				{ name: 'CODE', dataType: 'text', length: 3 }
			];

			const rules = generateLengthRules(variables, 'TEST');
			const data = [
				{ CODE: 'AB' }, // OK (2 chars)
				{ CODE: 'ABC' }, // OK (3 chars)
				{ CODE: 'ABCD' }, // Violation (4 chars)
				{ CODE: 'ABCDEF' } // Violation (6 chars)
			];

			const results = validate(data, rules, 'TEST');
			expect(results).toHaveLength(1);
			expect(results[0].issueCount).toBe(2);
			expect(results[0].affectedRows).toEqual([2, 3]);
		});

		it('should skip variables with a date/datetime/time display format, regardless of length', () => {
			// Length="5" here reflects TRTSDT's SAS internal numeric storage width
			// (a day-count), not the length of its ISO-8601 string representation —
			// not a meaningful check once the variable is a real date value.
			const variables: DefineVariableForValidation[] = [
				{ name: 'TRTSDT', dataType: 'integer', length: 5, displayFormat: 'date9.' },
				{ name: 'STARTDTM', dataType: 'integer', length: 8, displayFormat: 'DATETIME20.' },
				{ name: 'STARTTM', dataType: 'integer', length: 5, displayFormat: 'time8.' },
				{ name: 'USUBJID', dataType: 'text', length: 20 } // no displayFormat, still checked
			];

			const rules = generateLengthRules(variables, 'ADAE');

			expect(rules).toHaveLength(1);
			expect(rules[0].Core.Id).toBe('AUTO.LENGTH.ADAE.USUBJID');
		});

		it('should skip ALL numeric-typed variables regardless of display format, not just date-like ones', () => {
			// Real Define-XML from CDISCPILOT01's ADLBC: a plain derived ratio
			// (AVAL / A1HI), no date/datetime/time semantic at all, still declares
			// Length="8" — SAS's fixed numeric storage width, same as every one of
			// ADLBC's 204 numeric variables, verbatim, regardless of the value's
			// actual decimal precision (e.g. "1.03703703704", 13 chars). Comparing
			// a derived value's stringified length against that is never valid.
			const variables: DefineVariableForValidation[] = [
				{ name: 'R2A1LO', dataType: 'float', length: 8 },
				{ name: 'AVAL', dataType: 'float', length: 8 },
				{ name: 'USUBJID', dataType: 'text', length: 20 } // still checked
			];

			const rules = generateLengthRules(variables, 'ADLBC');

			expect(rules).toHaveLength(1);
			expect(rules[0].Core.Id).toBe('AUTO.LENGTH.ADLBC.USUBJID');
		});
	});

	describe('generateTypeRules', () => {
		it('should generate type rules for numeric variables', () => {
			const variables: DefineVariableForValidation[] = [
				{ name: 'AGE', dataType: 'integer' },
				{ name: 'WEIGHT', dataType: 'float' },
				{ name: 'SEX', dataType: 'text' } // Not numeric
			];

			const rules = generateTypeRules(variables, 'ADSL');

			expect(rules).toHaveLength(2);
			expect(rules[0].Core.Id).toBe('AUTO.TYPE.ADSL.AGE');
			expect(rules[0].Check.operator).toBe('not_matches_regex');
			expect(rules[1].Core.Id).toBe('AUTO.TYPE.ADSL.WEIGHT');
		});

		it('should use integer pattern for integer type', () => {
			const variables: DefineVariableForValidation[] = [{ name: 'AGE', dataType: 'integer' }];

			const rules = generateTypeRules(variables, 'TEST');
			expect(rules[0].Check.value).toBe('^-?\\d+$');
		});

		it('should use decimal pattern for float type', () => {
			const variables: DefineVariableForValidation[] = [{ name: 'WEIGHT', dataType: 'float' }];

			const rules = generateTypeRules(variables, 'TEST');
			expect(rules[0].Check.value).toBe('^-?\\d+(\\.\\d+)?$');
		});

		it('should detect type violations when validating', () => {
			const variables: DefineVariableForValidation[] = [{ name: 'AGE', dataType: 'integer' }];

			const rules = generateTypeRules(variables, 'TEST');
			const data = [
				{ AGE: '25' }, // OK
				{ AGE: '-10' }, // OK (negative)
				{ AGE: '25.5' }, // Violation (decimal in integer)
				{ AGE: 'twenty' }, // Violation (text)
				{ AGE: '' }, // Violation (empty doesn't match integer pattern)
				{ AGE: null } // OK (null - skip)
			];

			const results = validate(data, rules, 'TEST');
			expect(results).toHaveLength(1);
			expect(results[0].issueCount).toBe(3);
			expect(results[0].affectedRows).toEqual([2, 3, 4]);
		});

		it('should skip numeric-typed variables with a date/datetime/time display format', () => {
			// DataType="integer" def:DisplayFormat="date9." is standard, correct
			// Define-XML practice for a date variable stored as a SAS numeric
			// day-count — a bare-integer regex check doesn't apply to it, whether
			// the value is still the raw day-count or has been converted to an
			// ISO date string.
			const variables: DefineVariableForValidation[] = [
				{ name: 'TRTSDT', dataType: 'integer', displayFormat: 'date9.' },
				{ name: 'AGE', dataType: 'integer' } // no displayFormat, still checked
			];

			const rules = generateTypeRules(variables, 'ADAE');

			expect(rules).toHaveLength(1);
			expect(rules[0].Core.Id).toBe('AUTO.TYPE.ADAE.AGE');
		});
	});

	describe('generateRequiredRules', () => {
		it('should generate required rules for mandatory variables', () => {
			const variables: DefineVariableForValidation[] = [
				{ name: 'USUBJID', dataType: 'text', mandatory: true },
				{ name: 'SEX', dataType: 'text', mandatory: true },
				{ name: 'RACE', dataType: 'text', mandatory: false },
				{ name: 'AGE', dataType: 'integer' } // undefined mandatory
			];

			const rules = generateRequiredRules(variables, 'ADSL');

			expect(rules).toHaveLength(2);
			expect(rules[0].Core.Id).toBe('AUTO.REQUIRED.ADSL.USUBJID');
			expect(rules[0].Check).toEqual({
				name: 'USUBJID',
				operator: 'empty'
			});
			expect(rules[1].Core.Id).toBe('AUTO.REQUIRED.ADSL.SEX');
		});

		it('should detect missing required values when validating', () => {
			const variables: DefineVariableForValidation[] = [
				{ name: 'USUBJID', dataType: 'text', mandatory: true }
			];

			const rules = generateRequiredRules(variables, 'TEST');
			const data = [
				{ USUBJID: 'SUBJ001' }, // OK
				{ USUBJID: '' }, // Violation (empty)
				{ USUBJID: null }, // Violation (null)
				{ USUBJID: '  ' }, // Violation (whitespace only)
				{ USUBJID: 'SUBJ002' } // OK
			];

			const results = validate(data, rules, 'TEST');
			expect(results).toHaveLength(1);
			expect(results[0].issueCount).toBe(3);
			expect(results[0].affectedRows).toEqual([1, 2, 3]);
		});
	});

	describe('generateRulesFromDefine', () => {
		it('should generate all rule types', () => {
			const variables: DefineVariableForValidation[] = [
				{
					name: 'SEX',
					dataType: 'text',
					length: 1,
					mandatory: true,
					codelistItems: [
						{ codedValue: 'M', decode: 'Male' },
						{ codedValue: 'F', decode: 'Female' }
					]
				},
				{
					name: 'AGE',
					dataType: 'integer',
					length: 3,
					mandatory: true
				}
			];

			const rules = generateRulesFromDefine(variables, 'ADSL');

			// Should have: 1 codelist, 2 length, 1 type, 2 required = 6 rules
			expect(rules.length).toBeGreaterThanOrEqual(5);

			// Check we have each type
			const ruleTypes = rules.map((r) => r.Rule_Type);
			expect(ruleTypes).toContain('Codelist Check');
			expect(ruleTypes).toContain('Length Check');
			expect(ruleTypes).toContain('Type Check');
			expect(ruleTypes).toContain('Required Check');
		});

		it('should validate a complete dataset', () => {
			const variables: DefineVariableForValidation[] = [
				{
					name: 'SEX',
					dataType: 'text',
					length: 1,
					mandatory: true,
					codelistItems: [{ codedValue: 'M' }, { codedValue: 'F' }]
				},
				{
					name: 'AGE',
					dataType: 'integer',
					mandatory: true
				}
			];

			const rules = generateRulesFromDefine(variables, 'TEST');
			const data = [
				{ SEX: 'M', AGE: '25' }, // OK
				{ SEX: 'X', AGE: '30' }, // SEX codelist violation
				{ SEX: 'FF', AGE: '40' }, // SEX codelist + length violation
				{ SEX: '', AGE: '' }, // Both required violations
				{ SEX: 'F', AGE: 'old' } // AGE type violation
			];

			const results = validate(data, rules, 'TEST');

			// We should have multiple results for different rule types
			expect(results.length).toBeGreaterThan(0);

			// Check that we found codelist issues
			const codelistResults = results.filter((r) => r.ruleId.includes('CODELIST'));
			expect(codelistResults.length).toBeGreaterThan(0);
		});
	});

	describe('convertDefineVariables', () => {
		it('should pass displayFormat through to DefineVariableForValidation', () => {
			const converted = convertDefineVariables(
				[
					{
						variable: { name: 'TRTSDT', dataType: 'integer', length: 5, displayFormat: 'date9.' }
					},
					{ variable: { name: 'AGE', dataType: 'integer' } }
				],
				'ADAE'
			);

			expect(converted[0].displayFormat).toBe('date9.');
			expect(converted[1].displayFormat).toBeUndefined();
		});
	});
});
