import assert from 'node:assert/strict';
import test from 'node:test';
import { applyDefaults, builtInTypes, customFieldErrors, fieldValueError, needsFieldInput, typeDefinitionError } from '../src/work-item-types.ts';

const makeField = (changes = {}) => ({
  id: 'estimate', name: 'Estimate', kind: 'number', help: '', required: true,
  defaultValue: '0', options: [], hidden: false, ...changes,
});

test('required fields accept zero and No, and hidden values survive default application', () => {
  const [task] = builtInTypes();
  task.fields = [
    makeField(),
    makeField({ id: 'blocked', name: 'Blocked', kind: 'boolean', defaultValue: 'false' }),
    makeField({ id: 'old', hidden: true }),
  ];
  assert.deepEqual(customFieldErrors(task, {}), { estimate: 'Enter a value for Estimate.', blocked: 'Enter a value for Blocked.' });
  const values = applyDefaults(task, { old: '5' });
  assert.deepEqual(values, { estimate: '0', blocked: 'false', old: '5' });
  assert.deepEqual(customFieldErrors(task, values), {});
  assert.equal(applyDefaults(task, { estimate: '' }).estimate, '');
});

test('canvas saves need the editor while a visible required field has no usable value', () => {
  const [task] = builtInTypes();
  const needsInput = (field, values = {}) => {
    task.fields = [makeField(field)];
    return needsFieldInput(task, applyDefaults(task, values));
  };
  assert.equal(needsFieldInput(builtInTypes()[0], {}), false);
  assert.equal(needsInput({ defaultValue: '' }), true);
  assert.equal(needsInput({ defaultValue: '' }, { estimate: '  ' }), true);
  assert.equal(needsInput({ defaultValue: '' }, { estimate: '3' }), false);
  assert.equal(needsInput({ defaultValue: '1' }), false);
  assert.equal(needsInput({ defaultValue: '', required: false }), false);
  assert.equal(needsInput({ defaultValue: '', hidden: true }), false);
});

test('number, date, and picklist fields reject invalid values', () => {
  assert.equal(fieldValueError(makeField(), '-0.25'), '');
  assert.ok(fieldValueError(makeField(), 'Infinity'));
  assert.ok(fieldValueError(makeField(), '0x10'));
  const date = makeField({ kind: 'date' });
  assert.equal(fieldValueError(date, '2028-02-29'), '');
  assert.ok(fieldValueError(date, '2027-02-29'));
  assert.ok(fieldValueError(makeField({ kind: 'picklist', options: ['P1'] }), 'P2'));
});

test('schema edits protect existing values and keep an active type', () => {
  const [type] = builtInTypes();
  const field = makeField({ kind: 'picklist', defaultValue: '1', options: ['1', '2'] });
  type.fields = [field];
  const stored = [{ estimate: '2' }];
  assert.equal(typeDefinitionError({ ...type, name: 'Release', fields: [{ ...field, name: 'Level' }] }, [type], stored), '');
  assert.match(typeDefinitionError({ ...type, archived: true }, [type], stored), /at least one/);
  assert.match(typeDefinitionError({ ...type, fields: [{ ...field, kind: 'number' }] }, [type], stored), /saved values/);
  assert.match(typeDefinitionError({ ...type, fields: [{ ...field, options: ['0', '1'] }] }, [type], stored), /options already used/);
  assert.match(typeDefinitionError({ ...type, fields: [field, makeField({ id: 'another' })] }, [type], stored), /already used/);
});
