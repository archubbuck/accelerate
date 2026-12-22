import assert from 'node:assert/strict';
import test from 'node:test';
import { loadBoard } from '../src/board.ts';
import {
  buildWorkItemsView, customColumnId, defaultView, loadWorkItemsView, saveWorkItemsView, viewFields,
} from '../src/work-items-view.ts';

const rule = (field, operator, value = '') => ({ kind: 'rule', id: field, field, operator, value });
const group = (mode, ...children) => ({ kind: 'group', id: mode, mode, children });
const fieldsFor = ({ types, items }) => new Map(viewFields(types, items).map(field => [field.id, field]));
const root = () => loadBoard({ getItem: () => null });

test('nested All and Any filters ignore incomplete conditions and keep exact type scope', () => {
  const board = root();
  const view = {
    ...defaultView(), type: 'Task',
    filter: group('all', rule('type', 'is', 'Task'), group('any',
      rule('title', 'contains', 'CORE'),
      group('all', rule('status', 'is', 'Done'), rule('priority', 'is', 'Low')),
      group('all', rule('description', 'contains')),
    )),
  };
  const result = buildWorkItemsView(board.items, fieldsFor(board), view);
  assert.equal(result.filterCount, 4);
  assert.deepEqual(result.groups[0].rows.map(row => row.id), ['components', 'audit']);
});

test('custom numbers sort numerically and empty values match only the owning type', () => {
  const board = root();
  board.types.find(type => type.id === 'Task').fields.push({ id: 'estimate', name: 'Estimate', kind: 'number', hidden: false });
  board.items.find(item => item.id === 'tokens').customValues.estimate = '12';
  board.items.find(item => item.id === 'components').customValues.estimate = '2';
  const estimate = customColumnId('Task', 'estimate');
  const ascending = buildWorkItemsView(board.items, fieldsFor(board), {
    ...defaultView(), type: 'Task', sorts: [{ field: estimate, direction: 'asc' }],
  });
  assert.deepEqual(ascending.groups[0].rows.map(row => row.id), ['components', 'tokens', 'audit']);
  const empty = buildWorkItemsView(board.items, fieldsFor(board), {
    ...defaultView(), filter: group('all', rule(estimate, 'empty')),
  });
  assert.deepEqual(empty.groups[0].rows.map(row => row.id), ['audit']);
});

test('groups keep sorted order within each bucket and the input board keeps its original order', () => {
  const board = root();
  const original = board.items.map(row => row.id);
  const result = buildWorkItemsView(board.items, fieldsFor(board), {
    ...defaultView(), group: 'status',
    sorts: [{ field: 'priority', direction: 'desc' }, { field: 'title', direction: 'asc' }],
  });
  assert.deepEqual(result.groups.map(bucket => bucket.label), ['To do', 'In progress', 'Done']);
  assert.deepEqual(result.groups[1].rows.map(row => row.id), ['design', 'build', 'launch', 'components']);
  assert.deepEqual(board.items.map(row => row.id), original);
});

test('view preferences read legacy storage and writes use the Workbranch key', () => {
  const saved = new Map();
  const storage = { getItem: key => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value) };
  const view = { ...defaultView(), type: 'Task', color: 'priority', hidden: ['parent'], filter: group('any', rule('status', 'is', 'Done')) };
  saved.set('accelerate.project-tree.work-items-view.v1', JSON.stringify(view));
  assert.deepEqual(loadWorkItemsView(storage), view);

  const updated = { ...view, color: 'status' };
  saveWorkItemsView(storage, updated);
  assert.deepEqual(JSON.parse(saved.get('accelerate.workbranch.work-items-view.v1')), updated);
  assert.deepEqual(loadWorkItemsView(storage), updated);
  saved.set('accelerate.workbranch.work-items-view.v1', '{"filter":{"id":"root","kind":"group","mode":"bad"},"sorts":[null],"color":"unknown"}');
  assert.deepEqual(loadWorkItemsView(storage), defaultView());
});
