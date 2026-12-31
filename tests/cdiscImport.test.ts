/**
 * Tests for CDISC rule import compatibility
 */

import { describe, it, expect } from 'vitest';
import { exists } from '../src/operators/nullEmpty';
import { normalizeRule, expandWildcards, hasWildcards } from '../src/utils/cdiscRuleNormalizer';
import { cdiscToInternal } from '../src/utils/yamlFieldMapper';
import { validate } from '../src/RuleEngine';
import type { Rule } from '../src/types';

describe('exists operator', () => {
	it('returns true when value exists (not undefined)', () => {
		expect(exists('hello')).toBe(true);
		expect(exists('')).toBe(true); // empty string still exists
		expect(exists(null)).toBe(true); // null still means column exists
		expect(exists(0)).toBe(true);
		expect(exists(false)).toBe(true);
	});

	it('returns false when value is undefined (column does not exist)', () => {
		expect(exists(undefined)).toBe(false);
	});
});

describe('CDISC field mapping', () => {
	it('maps CDISC YAML field names to internal format', () => {
		const cdiscRule = {
			'Rule Type': 'Record Data',
			'Output Variables': ['AEOCCUR'],
			'Target Variable': 'AEOCCUR',
			Core: { Id: 'TEST-001' },
			Authorities: [
				{
					Organization: 'CDISC',
					Standards: [
						{
							Name: 'SDTMIG',
							References: [
								{
									'Rule Identifier': { Id: 'CG0040' },
									'Cited Guidance': 'Some guidance text'
								}
							]
						}
					]
				}
			]
		};

		const internal = cdiscToInternal(cdiscRule);

		expect(internal).toHaveProperty('Rule_Type', 'Record Data');
		expect(internal).toHaveProperty('Output_Variables', ['AEOCCUR']);
		expect(internal).toHaveProperty('Target_Variable', 'AEOCCUR');
		expect(internal.Authorities[0].Standards[0].References[0]).toHaveProperty('Rule_Identifier');
		expect(internal.Authorities[0].Standards[0].References[0]).toHaveProperty('Cited_Guidance');
	});
});

describe('Rule normalization', () => {
	it('adds default Executability when missing', () => {
		const rawRule = {
			Core: { Id: 'TEST-001', Version: '1', Status: 'Published' },
			Description: 'Test rule',
			Check: { name: 'VAR', operator: 'empty' },
			Outcome: { Message: 'Error' },
			Sensitivity: 'Record',
			Rule_Type: 'Record Data'
		};

		const normalized = normalizeRule(rawRule);

		expect(normalized.Executability).toBe('Fully Executable');
	});

	it('preserves existing Executability', () => {
		const rawRule = {
			Core: { Id: 'TEST-001', Version: '1', Status: 'Published' },
			Description: 'Test rule',
			Executability: 'Partially Executable',
			Check: { name: 'VAR', operator: 'empty' },
			Outcome: { Message: 'Error' },
			Sensitivity: 'Record',
			Rule_Type: 'Record Data'
		};

		const normalized = normalizeRule(rawRule);

		expect(normalized.Executability).toBe('Partially Executable');
	});
});

describe('Wildcard expansion', () => {
	it('detects rules with wildcards', () => {
		const ruleWithWildcard: Rule = {
			Core: { Id: 'TEST-001', Version: '1', Status: 'Published' },
			Description: 'Test',
			Executability: 'Fully Executable',
			Sensitivity: 'Record',
			Rule_Type: 'Record Data',
			Check: { name: '--SCAT', operator: 'non_empty' },
			Outcome: { Message: '--SCAT error' }
		};

		const ruleWithoutWildcard: Rule = {
			Core: { Id: 'TEST-002', Version: '1', Status: 'Published' },
			Description: 'Test',
			Executability: 'Fully Executable',
			Sensitivity: 'Record',
			Rule_Type: 'Record Data',
			Check: { name: 'AEOCCUR', operator: 'exists' },
			Outcome: { Message: 'AEOCCUR error' }
		};

		expect(hasWildcards(ruleWithWildcard)).toBe(true);
		expect(hasWildcards(ruleWithoutWildcard)).toBe(false);
	});

	it('expands -- wildcards in condition names', () => {
		const rule: Rule = {
			Core: { Id: 'TEST-001', Version: '1', Status: 'Published' },
			Description: 'Test',
			Executability: 'Fully Executable',
			Sensitivity: 'Record',
			Rule_Type: 'Record Data',
			Check: {
				all: [
					{ name: '--SCAT', operator: 'non_empty' },
					{ name: '--SCAT', operator: 'equal_to', value: '--CAT' }
				]
			},
			Target_Variable: '--SCAT',
			Outcome: {
				Message: '--SCAT is equal to --CAT',
				Output_Variables: ['--CAT', '--SCAT']
			}
		};

		const expanded = expandWildcards(rule, 'AE');
		const checkAll = (
			expanded.Check as { all: { name: string; operator: string; value?: unknown }[] }
		).all;

		// Check condition names
		expect(checkAll[0].name).toBe('AESCAT');
		expect(checkAll[1].name).toBe('AESCAT');

		// Check condition values - column references are wrapped as { $column: "NAME" }
		expect(checkAll[1].value).toEqual({ $column: 'AECAT' });

		// Check Target_Variable
		expect(expanded.Target_Variable).toBe('AESCAT');

		// Check Output_Variables
		expect(expanded.Outcome.Output_Variables).toEqual(['AECAT', 'AESCAT']);

		// Check message
		expect(expanded.Outcome.Message).toBe('AESCAT is equal to AECAT');
	});
});

describe('End-to-end CDISC rule import', () => {
	it('validates data with an imported CDISC-format rule', () => {
		// Simulated CDISC rule (CORE-000012 style)
		const cdiscRule = {
			Check: { name: 'AEOCCUR', operator: 'exists' },
			Core: { Id: 'CORE-000012', Version: '1', Status: 'Published' },
			Description: 'AEOCCUR should not exist in AE',
			Outcome: { Message: 'AEOCCUR is present in AE dataset.' },
			Sensitivity: 'Dataset',
			'Rule Type': 'Record Data',
			Scope: { Domains: { Include: ['AE'] } }
		};

		// Normalize the rule
		const normalized = normalizeRule(cdiscToInternal(cdiscRule));

		// Test data - some rows have AEOCCUR (violation), some don't
		const data = [
			{ USUBJID: '001', AETERM: 'Headache', AEOCCUR: 'Y' }, // Violation: AEOCCUR exists
			{ USUBJID: '002', AETERM: 'Nausea' }, // OK: AEOCCUR doesn't exist
			{ USUBJID: '003', AETERM: 'Fatigue', AEOCCUR: 'N' } // Violation: AEOCCUR exists
		];

		const results = validate(data, [normalized], 'AE');

		expect(results.length).toBe(1);
		expect(results[0].ruleId).toBe('CORE-000012');
		expect(results[0].issueCount).toBe(2); // Rows 0 and 2 have AEOCCUR
		expect(results[0].affectedRows).toEqual([0, 2]);
	});

	it('validates data with wildcard expansion', () => {
		// Rule using -- wildcards
		const rule: Rule = {
			Core: { Id: 'CORE-000237', Version: '1', Status: 'Published' },
			Description: 'Test --SCAT equals --CAT',
			Executability: 'Fully Executable',
			Sensitivity: 'Record',
			Rule_Type: 'Record Data',
			Check: {
				all: [
					{ name: '--SCAT', operator: 'non_empty' },
					{ name: '--SCAT', operator: 'equal_to', value: '--CAT' }
				]
			},
			Target_Variable: '--SCAT',
			Outcome: { Message: '--SCAT equals --CAT', Output_Variables: ['--SCAT', '--CAT'] },
			Scope: { Domains: { Include: ['ALL'] } }
		};

		// Expand for AE domain
		const expanded = expandWildcards(rule, 'AE');

		// Test data
		const data = [
			{ AECAT: 'General', AESCAT: 'General' }, // Violation: AESCAT equals AECAT
			{ AECAT: 'General', AESCAT: 'Specific' }, // OK: different values
			{ AECAT: 'General', AESCAT: '' }, // OK: AESCAT is empty
			{ AECAT: 'Pain', AESCAT: 'Pain' } // Violation
		];

		const results = validate(data, [expanded], 'AE');

		expect(results.length).toBe(1);
		expect(results[0].issueCount).toBe(2);
		expect(results[0].affectedRows).toEqual([0, 3]);
	});
});
