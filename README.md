# cdisc-validation-engine

TypeScript validation engine for clinical data, compatible with CDISC Rules Engine format.

## Installation

```bash
npm install cdisc-validation-engine
```

## Features

- **CDISC-compatible rule format** - Rules use YAML/JSON format compatible with CDISC Rules Engine
- **24+ operators** - Codelist checks, comparisons, string matching, length validation, regex
- **Auto-generate rules** - Generate validation rules from Define-XML metadata
- **Complex conditions** - Support for AND/OR/NOT logic with nested conditions
- **Zero dependencies** - Pure TypeScript, works in browser or Node.js

## Quick Start

### Basic Validation

```typescript
import { validate } from 'cdisc-validation-engine';

// Your clinical data
const data = [
  { USUBJID: '001', SEX: 'M', AGE: 45 },
  { USUBJID: '002', SEX: 'F', AGE: 32 },
  { USUBJID: '003', SEX: 'X', AGE: 28 },  // Invalid SEX
];

// Define validation rules
const rules = [{
  Core: { Id: 'CODELIST.SEX', Version: '1', Status: 'Published' },
  Description: 'SEX must be M or F',
  Sensitivity: 'Record',
  Executability: 'Fully Executable',
  Rule_Type: 'Codelist Check',
  Check: {
    name: 'SEX',
    operator: 'is_not_contained_by',
    value: ['M', 'F']
  },
  Outcome: { Message: 'Invalid SEX value' }
}];

// Run validation
const results = validate(data, rules);

console.log(results[0]);
// {
//   ruleId: 'CODELIST.SEX',
//   columnId: 'SEX',
//   issueCount: 1,
//   affectedRows: [2],
//   message: '1 issue: Invalid SEX value (e.g., X)'
// }
```

### Auto-Generate Rules from Define-XML

```typescript
import { generateRulesFromDefine } from 'cdisc-validation-engine';

// Variable metadata (from your Define-XML)
const variables = [
  {
    name: 'SEX',
    dataType: 'text',
    domain: 'DM',
    codelistItems: [
      { codedValue: 'M', decode: 'Male' },
      { codedValue: 'F', decode: 'Female' }
    ]
  },
  {
    name: 'AGE',
    dataType: 'integer',
    domain: 'DM'
  },
  {
    name: 'USUBJID',
    dataType: 'text',
    length: 20,
    mandatory: true,
    domain: 'DM'
  }
];

// Auto-generate all rule types
const rules = generateRulesFromDefine(variables, 'DM');
// Generates: codelist checks, type checks, length checks, required checks

const results = validate(data, rules);
```

### Complex Conditions

```typescript
// AND logic - all conditions must be true
const rule = {
  Check: {
    all: [
      { name: 'VISITNUM', operator: 'greater_than', value: 0 },
      { name: 'VISIT', operator: 'non_empty' }
    ]
  }
};

// OR logic - any condition can be true
const rule = {
  Check: {
    any: [
      { name: 'STATUS', operator: 'equal_to', value: 'COMPLETE' },
      { name: 'STATUS', operator: 'equal_to', value: 'PARTIAL' }
    ]
  }
};

// Negation
const rule = {
  Check: {
    not: { name: 'VALUE', operator: 'empty' }
  }
};

// Nested conditions
const rule = {
  Check: {
    all: [
      { name: 'TYPE', operator: 'equal_to', value: 'REQUIRED' },
      {
        any: [
          { name: 'VALUE', operator: 'non_empty' },
          { name: 'REASON', operator: 'non_empty' }
        ]
      }
    ]
  }
};
```

## Available Operators

| Category | Operators |
|----------|-----------|
| **Codelist** | `is_contained_by`, `is_not_contained_by` |
| **Null/Empty** | `empty`, `non_empty` |
| **Comparison** | `equal_to`, `not_equal_to`, `greater_than`, `less_than`, `greater_than_or_equal_to`, `less_than_or_equal_to` |
| **String** | `contains`, `does_not_contain`, `starts_with`, `ends_with`, `matches_regex`, `not_matches_regex` |
| **Length** | `longer_than`, `shorter_than`, `has_equal_length`, `has_not_equal_length`, `length_in_range` |

## Rule Format

Rules follow CDISC Rules Engine YAML/JSON format:

```typescript
interface Rule {
  Core: {
    Id: string;              // e.g., "AUTO.CODELIST.SEX"
    Version: string;
    Status: 'Draft' | 'Published';
  };
  Description: string;
  Sensitivity: 'Record' | 'Dataset' | 'Value';
  Executability: 'Fully Executable' | 'Partially Executable';
  Rule_Type: string;         // e.g., "Codelist Check"
  Scope?: {
    Domains?: {
      Include?: string[];    // e.g., ["DM", "AE"]
      Exclude?: string[];
    };
  };
  Check: ConditionComposite;
  Outcome: {
    Message: string;
    Output_Variables?: string[];
  };
}
```

## Validation Results

```typescript
interface ValidationResult {
  ruleId: string;           // e.g., "AUTO.CODELIST.SEX"
  columnId: string;         // e.g., "SEX"
  severity: 'error' | 'warning' | 'info';
  issueCount: number;       // Number of rows with violations
  affectedRows: number[];   // Row indices that failed
  message: string;          // Human-readable message
  details?: {
    invalidValues: Map<string, number>;  // value → count
    rule?: Rule;
  };
}
```

## API Reference

### Core Functions

```typescript
// Run validation
validate(data: DataRow[], rules: Rule[], domain?: string): ValidationResult[]

// Validate with summary statistics
validateWithSummary(datasetId: string, data: DataRow[], rules: Rule[], domain?: string): DatasetValidationSummary

// Check if rule applies to domain
ruleAppliesToDomain(rule: Rule, domain: string): boolean
```

### Rule Generators

```typescript
// Generate all rule types from Define-XML variables
generateRulesFromDefine(variables: DefineVariableForValidation[], domain: string): Rule[]

// Generate specific rule types
generateCodelistRules(variables: DefineVariableForValidation[], domain: string): Rule[]
generateLengthRules(variables: DefineVariableForValidation[], domain: string): Rule[]
generateTypeRules(variables: DefineVariableForValidation[], domain: string): Rule[]
generateRequiredRules(variables: DefineVariableForValidation[], domain: string): Rule[]
```

### Condition Evaluation

```typescript
// Evaluate a condition against a data row
evaluateCondition(condition: ConditionComposite, row: DataRow): boolean

// Find all rows that fail a condition
findFailingRows(condition: ConditionComposite, data: DataRow[]): number[]
```

## Integration with define-xml-parser

```typescript
import { parseDefineXML } from 'define-xml-parser';
import { generateRulesFromDefine, validate } from 'cdisc-validation-engine';

// Parse Define-XML
const define = await parseDefineXML(xmlString);

// Convert to validation format
const variables = define.ItemDefs.map(item => ({
  name: item.Name,
  dataType: item.DataType,
  length: item.Length ? parseInt(item.Length) : undefined,
  domain: item.Dataset,
  mandatory: false,
  codelistItems: getCodelistItems(define, item.CodeListOID)
}));

// Generate and run rules
const rules = generateRulesFromDefine(variables, 'ADSL');
const results = validate(myData, rules);
```

## Related Packages

- [cdisc-types](https://www.npmjs.com/package/cdisc-types) - TypeScript type definitions for CDISC standards
- [define-xml-parser](https://www.npmjs.com/package/define-xml-parser) - Parse and serialize Define-XML documents

## License

MIT
