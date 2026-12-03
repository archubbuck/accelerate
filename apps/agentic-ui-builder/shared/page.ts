import { parseDocument, stringify } from 'yaml';
import { z } from 'zod';

const label = z.string().trim().min(1).max(120);
const copy = z.string().trim().min(1).max(1400);
const field = z.object({
  label,
  kind: z.enum(['text', 'email', 'number', 'textarea', 'select']),
  required: z.boolean().optional(),
  options: z.array(label).min(1).max(12).optional(),
}).strict().superRefine((value, ctx) => {
  if ((value.kind === 'select') !== Boolean(value.options)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Only select fields require options.' });
  }
});

const block = z.discriminatedUnion('type', [
  z.object({ type: z.literal('card'), title: label, body: copy }).strict(),
  z.object({ type: z.literal('metric'), label, value: label, detail: copy.optional() }).strict(),
  z.object({
    type: z.literal('notice'),
    tone: z.enum(['info', 'success', 'warning', 'error']),
    text: copy,
  }).strict(),
  z.object({
    type: z.literal('details'),
    title: label,
    items: z.array(z.object({ label, value: copy }).strict()).min(1).max(16),
  }).strict(),
  z.object({
    type: z.literal('table'),
    title: label,
    columns: z.array(label).min(1).max(8),
    rows: z.array(z.array(z.string().max(160)).max(8)).max(24),
  }).strict(),
  z.object({
    type: z.literal('form'),
    title: label,
    description: copy.optional(),
    fields: z.array(field).min(1).max(10),
    submitLabel: label,
  }).strict(),
]).superRefine((value, ctx) => {
  if (value.type === 'table' && value.rows.some(row => row.length !== value.columns.length)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Each table row must match its columns.' });
  }
});

export const pageSchema = z.object({
  version: z.literal(1),
  title: label,
  description: copy.optional(),
  sections: z.array(z.object({
    title: label.optional(),
    columns: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    blocks: z.array(block).min(1).max(8),
  }).strict()).min(1).max(8),
}).strict();

const replySchema = z.object({
  reply: z.string().trim().min(1).max(1000),
  page: pageSchema.nullable(),
}).strict();

export const promptLimit = 4000;
export const historyLimit = 12;
const yamlLimit = 36_000;

export const messageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().trim().min(1).max(promptLimit),
}).strict();

export const requestSchema = z.object({
  prompt: z.string().trim().min(1).max(promptLimit),
  currentYaml: z.string().max(yamlLimit).nullable(),
  history: z.array(messageSchema).max(historyLimit),
}).strict();

export type Page = z.infer<typeof pageSchema>;
export type Message = z.infer<typeof messageSchema>;
export type BuilderRequest = z.infer<typeof requestSchema>;

function readYaml(source: string) {
  if (source.length > yamlLimit) throw new Error('The YAML definition is too large.');
  const document = parseDocument(source, { schema: 'core', version: '1.2', merge: false });
  if (document.errors.length || document.warnings.length) throw new Error('The YAML definition is invalid.');
  return document.toJS({ maxAliasCount: 0 });
}

export function parsePage(source: string): Page {
  return pageSchema.parse(readYaml(source));
}

export function serializePage(page: Page): string {
  const source = stringify(pageSchema.parse(page), { lineWidth: 0 });
  if (source.length > yamlLimit) throw new Error('The YAML definition is too large.');
  return source;
}

export function parseModelReply(source: string): { reply: string; yaml: string | null } {
  const { reply, page } = replySchema.parse(readYaml(source));
  return { reply, yaml: page ? serializePage(page) : null };
}
