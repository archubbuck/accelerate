import type { TypeIcon } from './icons';

const BUILT_IN_TYPES = ['Milestone', 'Epic', 'Task', 'Bug'] as const;

export const TYPE_COLORS = {
  Milestone: 'Mint', Epic: 'Purple', Task: 'Blue', Bug: 'Rose',
  Amber: 'Amber', Orange: 'Orange', Crimson: 'Crimson', Pink: 'Pink',
  Indigo: 'Indigo', Cyan: 'Cyan', Lime: 'Lime', Slate: 'Slate',
} as const;
export type TypeColor = keyof typeof TYPE_COLORS;

export const FIELD_KINDS = {
  text: 'Text', multiline: 'Long text', number: 'Number', date: 'Date',
  boolean: 'Yes / No', picklist: 'Picklist',
} as const;
export type FieldKind = keyof typeof FIELD_KINDS;
export type CustomValues = Record<string, string | undefined>;

export interface FieldDefinition {
  id: string;
  name: string;
  kind: FieldKind;
  help: string;
  required: boolean;
  defaultValue: string;
  options: string[];
  hidden: boolean;
}

export interface WorkItemType {
  id: string;
  name: string;
  description: string;
  color: TypeColor;
  icon: TypeIcon;
  archived: boolean;
  fields: FieldDefinition[];
}

export function builtInTypes(): WorkItemType[] {
  return BUILT_IN_TYPES.map(name => ({
    id: name, name, description: '', color: name, icon: name, archived: false, fields: [],
  }));
}

export function fieldValueError(field: Pick<FieldDefinition, 'name' | 'kind' | 'required' | 'options'>, value: string): string {
  if (!value.trim()) return field.required ? `Enter a value for ${field.name}.` : '';
  switch (field.kind) {
    case 'number':
      return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value) && Number.isFinite(Number(value))
        ? '' : 'Enter a valid number.';
    case 'date': {
      const date = new Date(value);
      return /^\d{4}-\d{2}-\d{2}$/.test(value) && !value.startsWith('0000')
        && Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
        ? '' : 'Enter a valid date.';
    }
    case 'boolean':
      return value === 'true' || value === 'false' ? '' : 'Choose Yes or No.';
    case 'picklist':
      return field.options.includes(value) ? '' : 'Choose a value from the list.';
    default:
      return '';
  }
}

export function visibleFields(type: WorkItemType | undefined): FieldDefinition[] {
  return type?.fields.filter(field => !field.hidden) ?? [];
}

export function applyDefaults(type: WorkItemType | undefined, values: CustomValues): CustomValues {
  const defaults = visibleFields(type).filter(field => field.defaultValue !== '');
  return { ...Object.fromEntries(defaults.map(field => [field.id, field.defaultValue])), ...values };
}

export function customFieldErrors(type: WorkItemType | undefined, values: CustomValues): CustomValues {
  const errors: CustomValues = {};
  for (const field of visibleFields(type)) {
    const error = fieldValueError(field, values[field.id] ?? '');
    if (error) errors[field.id] = error;
  }
  return errors;
}

/** The canvas saves without a form, so an item that still needs input has to open in the full editor. */
export function needsFieldInput(type: WorkItemType | undefined, values: CustomValues): boolean {
  return Object.keys(customFieldErrors(type, values)).length > 0;
}

export function typeDefinitionError(
  type: WorkItemType, types: WorkItemType[], itemValues: readonly CustomValues[],
): string {
  if (!type.name.trim()) return 'Enter a work item type name.';
  if (types.some(other => other.id !== type.id && other.name.toLowerCase() === type.name.trim().toLowerCase())) {
    return 'A work item type already uses this name.';
  }
  if (type.archived && !types.some(other => other.id !== type.id && !other.archived)) {
    return 'Keep at least one work item type active.';
  }
  const names = new Set(['title', 'description', 'status', 'priority', 'parent node', 'work item type']);
  const previous = types.find(other => other.id === type.id);
  for (const field of type.fields) {
    if (!field.name.trim()) return 'Enter a name for every custom field.';
    const label = field.name.trim().toLowerCase();
    if (names.has(label)) return `“${field.name}” is already used by another field.`;
    names.add(label);
    if (field.kind === 'picklist' && (!field.options.length || new Set(field.options).size !== field.options.length)) {
      return `Add distinct picklist options for “${field.name}”.`;
    }
    if (field.defaultValue && fieldValueError(field, field.defaultValue)) {
      return `Enter a valid default value for “${field.name}”.`;
    }
    const values = itemValues.map(values => values[field.id] ?? '').filter(value => value.trim());
    const oldField = previous?.fields.find(other => other.id === field.id);
    if (values.length && oldField?.kind !== field.kind) {
      return `“${field.name}” already has saved values. Hide it and add a new field to use a different format.`;
    }
    if (values.some(value => fieldValueError(field, value))) {
      return `Keep the options already used by saved items for “${field.name}”.`;
    }
  }
  return '';
}

export function formatFieldValue(field: FieldDefinition, value = ''): string {
  if (!value) return '—';
  return field.kind === 'boolean' ? (value === 'true' ? 'Yes' : 'No') : value;
}
