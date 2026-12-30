/**
 * Define-XML Rule Generator
 *
 * Automatically generates validation rules from Define-XML metadata.
 * Supports:
 * - Codelist validation rules
 * - Length validation rules
 * - Type validation rules
 * - Required variable rules
 */

import type { Rule, ConditionComposite, DefineVariableForValidation } from '../types';

// =============================================================================
// SAS Date/Datetime/Time Display Format Detection
// =============================================================================

/**
 * SAS date/datetime/time format base names (no width/decimal suffix), mirroring
 * pandas.io.sas.sas_constants' sas_date_formats/sas_datetime_formats exactly
 * (same source of truth used by sas7bdat.worker.js's own date-format handling),
 * plus the time-of-day formats pandas has no concept of at all.
 */
const SAS_DATE_FORMATS = new Set([
	'DATE',
	'DAY',
	'DDMMYY',
	'DOWNAME',
	'JULDAY',
	'JULIAN',
	'MMDDYY',
	'MMYY',
	'MMYYC',
	'MMYYD',
	'MMYYP',
	'MMYYS',
	'MMYYN',
	'MONNAME',
	'MONTH',
	'MONYY',
	'QTR',
	'QTRR',
	'NENGO',
	'WEEKDATE',
	'WEEKDATX',
	'WEEKDAY',
	'WEEKV',
	'WORDDATE',
	'WORDDATX',
	'YEAR',
	'YYMM',
	'YYMMC',
	'YYMMD',
	'YYMMP',
	'YYMMS',
	'YYMMN',
	'YYMON',
	'YYMMDD',
	'YYQ',
	'YYQC',
	'YYQD',
	'YYQP',
	'YYQS',
	'YYQN',
	'YYQR',
	'YYQRC',
	'YYQRD',
	'YYQRP',
	'YYQRS',
	'YYQRN',
	'YYMMDDP',
	'YYMMDDC',
	'E8601DA',
	'YYMMDDN',
	'MMDDYYC',
	'MMDDYYS',
	'MMDDYYD',
	'YYMMDDS',
	'B8601DA',
	'DDMMYYN',
	'YYMMDDD',
	'DDMMYYB',
	'DDMMYYP',
	'MMDDYYP',
	'YYMMDDB',
	'MMDDYYN',
	'DDMMYYC',
	'DDMMYYD',
	'DDMMYYS',
	'MINGUO'
]);

const SAS_DATETIME_FORMATS = new Set([
	'DATETIME',
	'DTWKDATX',
	'B8601DN',
	'B8601DT',
	'B8601DX',
	'B8601DZ',
	'B8601LX',
	'E8601DN',
	'E8601DT',
	'E8601DX',
	'E8601DZ',
	'E8601LX',
	'DATEAMPM',
	'DTDATE',
	'DTMONYY',
	'DTYEAR',
	'TOD',
	'MDYAMPM'
]);

const SAS_TIME_FORMATS = new Set(['TIME', 'HHMM', 'TIMEAMPM', 'MMSS']);

/**
 * Define-XML DataType values backed by SAS's fixed-width numeric storage
 * (always the same byte width, commonly 8, regardless of the value's actual
 * magnitude or decimal precision) rather than a character/string storage
 * length. Shared by generateLengthRules and generateTypeRules.
 */
const NUMERIC_DATA_TYPES = new Set(['integer', 'float', 'double', 'decimal']);

/**
 * True if a Define-XML def:DisplayFormat value (e.g. "date9.", "datetime20.",
 * "$CHAR10.") names a SAS date/datetime/time format. Such variables are commonly
 * declared with DataType="integer" (their underlying SAS numeric storage type) —
 * that's correct Define-XML practice, not a data error, so Length/Type Check
 * rules (which assume the value looks like a bare integer) don't apply to them.
 */
function isDateLikeDisplayFormat(displayFormat: string | null | undefined): boolean {
	if (!displayFormat) return false;
	// Strip trailing width/decimal digits and the terminating dot to get the bare
	// format name, e.g. "date9." -> "DATE", "datetime20.3" -> "DATETIME".
	const baseFormat = displayFormat
		.trim()
		.toUpperCase()
		.replace(/[0-9.]+$/, '');
	return (
		SAS_DATE_FORMATS.has(baseFormat) ||
		SAS_DATETIME_FORMATS.has(baseFormat) ||
		SAS_TIME_FORMATS.has(baseFormat)
	);
}

// =============================================================================
// Rule Factory
// =============================================================================

interface RuleParams {
	idPrefix: string;
	variableName: string;
	domain?: string;
	ruleType: string;
	description: string;
	message: string;
	check: ConditionComposite;
}

function createRule(params: RuleParams): Rule {
	const ruleId = `AUTO.${params.idPrefix}.${params.domain || 'UNKNOWN'}.${params.variableName}`;
	return {
		Core: {
			Id: ruleId,
			Version: '1',
			Status: 'Draft'
		},
		Authorities: [
			{
				Organization: 'Auto-Generated',
				Standards: [
					{
						Name: params.domain || 'ALL',
						Version: '1.0',
						References: [
							{
								Rule_Identifier: { Id: ruleId, Version: '1' },
								Origin: 'Define-XML Auto-Generation',
								Version: '1.0'
							}
						]
					}
				]
			}
		],
		Description: params.description,
		Sensitivity: 'Record',
		Executability: 'Fully Executable',
		Rule_Type: params.ruleType,
		Target_Variable: params.variableName,
		Scope: {
			Domains: {
				Include: params.domain ? [params.domain] : ['ALL']
			}
		},
		Check: params.check,
		Outcome: {
			Message: params.message,
			Output_Variables: [params.variableName]
		}
	};
}

// =============================================================================
// Rule Generators
// =============================================================================

/**
 * Generate codelist validation rules from Define-XML variables.
 * Creates one rule per variable that has a codelist defined.
 */
export function generateCodelistRules(
	variables: DefineVariableForValidation[],
	domain?: string
): Rule[] {
	const rules: Rule[] = [];

	for (const variable of variables) {
		if (!variable.codelistItems || variable.codelistItems.length === 0) continue;

		const allowedValues = variable.codelistItems.map((item) => item.codedValue);

		rules.push(
			createRule({
				idPrefix: 'CODELIST',
				variableName: variable.name,
				domain,
				ruleType: 'Codelist Check',
				description: `${variable.name} values must be in the defined codelist`,
				message: `Value not in codelist for ${variable.name}`,
				check: { name: variable.name, operator: 'is_not_contained_by', value: allowedValues }
			})
		);
	}

	return rules;
}

/**
 * Generate length validation rules from Define-XML variables.
 * Creates one rule per variable that has a length defined.
 */
export function generateLengthRules(
	variables: DefineVariableForValidation[],
	domain?: string
): Rule[] {
	const rules: Rule[] = [];

	for (const variable of variables) {
		if (!variable.length || variable.length <= 0) continue;
		// Length is only a meaningful "max string length" constraint for
		// text/character variables. For any numeric DataType, Define-XML's
		// Length reflects SAS's fixed internal numeric storage width (always
		// the same small number, typically 8, regardless of the value's actual
		// magnitude or decimal precision — confirmed against real Define-XML:
		// every single one of ADLBC's 204 numeric variables declares Length="8"
		// verbatim) — comparing a computed/derived value's stringified length
		// against it is never a valid check, date-typed or not.
		const dataType = variable.dataType?.toLowerCase() || '';
		if (NUMERIC_DATA_TYPES.has(dataType)) continue;

		rules.push(
			createRule({
				idPrefix: 'LENGTH',
				variableName: variable.name,
				domain,
				ruleType: 'Length Check',
				description: `${variable.name} must not exceed ${variable.length} characters`,
				message: `${variable.name} exceeds maximum length of ${variable.length}`,
				check: { name: variable.name, operator: 'longer_than', value: variable.length }
			})
		);
	}

	return rules;
}

/**
 * Generate type validation rules from Define-XML variables.
 * Creates rules for numeric variables to check they contain valid numbers.
 */
export function generateTypeRules(
	variables: DefineVariableForValidation[],
	domain?: string
): Rule[] {
	const rules: Rule[] = [];
	const numericTypes = ['integer', 'float', 'double', 'decimal'];

	for (const variable of variables) {
		const dataType = variable.dataType?.toLowerCase() || '';
		if (!numericTypes.includes(dataType)) continue;
		// A numeric dataType with a date/datetime/time display format (e.g.
		// DataType="integer" def:DisplayFormat="date9.") describes SAS's internal
		// storage type, not the variable's actual semantic value — a bare-integer
		// regex check doesn't apply once the value is a real date, and never
		// applied correctly to the raw day-count either.
		if (isDateLikeDisplayFormat(variable.displayFormat)) continue;

		const pattern = dataType === 'integer' ? '^-?\\d+$' : '^-?\\d+(\\.\\d+)?$';

		rules.push(
			createRule({
				idPrefix: 'TYPE',
				variableName: variable.name,
				domain,
				ruleType: 'Type Check',
				description: `${variable.name} must contain valid ${dataType} values`,
				message: `${variable.name} contains invalid ${dataType} value`,
				check: { name: variable.name, operator: 'not_matches_regex', value: pattern }
			})
		);
	}

	return rules;
}

/**
 * Generate required variable rules from Define-XML variables.
 * Creates one rule per mandatory variable.
 */
export function generateRequiredRules(
	variables: DefineVariableForValidation[],
	domain?: string
): Rule[] {
	const rules: Rule[] = [];

	for (const variable of variables) {
		if (!variable.mandatory) continue;

		rules.push(
			createRule({
				idPrefix: 'REQUIRED',
				variableName: variable.name,
				domain,
				ruleType: 'Required Check',
				description: `${variable.name} is required and must not be empty`,
				message: `Required variable ${variable.name} is missing`,
				check: { name: variable.name, operator: 'empty' }
			})
		);
	}

	return rules;
}

/**
 * Generate all validation rules from Define-XML variables.
 * This is the main entry point for rule generation.
 */
export function generateRulesFromDefine(
	variables: DefineVariableForValidation[],
	domain?: string
): Rule[] {
	return [
		...generateCodelistRules(variables, domain),
		...generateLengthRules(variables, domain),
		...generateTypeRules(variables, domain),
		...generateRequiredRules(variables, domain)
	];
}

/**
 * Convert DefineVariable (from data-table-v3) to DefineVariableForValidation.
 */
export function convertDefineVariables(
	defineVariables: Array<{
		variable: { name: string; dataType: string; length?: number; displayFormat?: string };
		codeList?: { items: Array<{ codedValue: string; decode: string }> };
		mandatory?: boolean;
	}>,
	domain?: string
): DefineVariableForValidation[] {
	return defineVariables.map((dv) => ({
		name: dv.variable.name,
		dataType: dv.variable.dataType,
		length: dv.variable.length,
		displayFormat: dv.variable.displayFormat,
		mandatory: dv.mandatory,
		domain,
		codelistItems: dv.codeList?.items.map((item) => ({
			codedValue: item.codedValue,
			decode: item.decode
		}))
	}));
}
