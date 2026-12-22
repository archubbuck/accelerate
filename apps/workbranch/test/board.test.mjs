import assert from 'node:assert/strict';
import test from 'node:test';
import { CARD_WIDTH, STORAGE_KEY, loadBoard, parentOptions, positionBelow, removeItem } from '../src/board.ts';

const fixture = () => loadBoard({ getItem: () => null });

test('editing a node excludes itself and all of its descendants as possible parents', () => {
  const { items } = fixture();
  assert.deepEqual(parentOptions(items, 'launch'), []);
  assert.deepEqual(parentOptions(items, 'design').map(item => item.id),
    ['launch', 'build', 'content', 'overflow', 'audit']);
});

test('deleting an intermediate node reconnects its children to its parent', () => {
  const board = fixture();
  const result = removeItem(board, board.items.find(item => item.id === 'design'));
  assert.deepEqual(result.items.filter(item => item.parentId === 'launch').map(item => item.id),
    ['build', 'content', 'tokens', 'components']);
  assert.equal(result.nextNumber, board.nextNumber);
});

test('branch creation places the child below its parent without covering existing nodes', () => {
  const { items } = fixture();
  const parent = items.find(item => item.id === 'design');
  const position = positionBelow(parent, items);
  assert.ok(position.y > parent.y);
  for (const item of items.filter(item => item.y === position.y)) {
    assert.ok(Math.abs(item.x - position.x) >= CARD_WIDTH);
  }
});

test('a saved empty tree stays empty and unreadable storage falls back to the demo', () => {
  const board = loadBoard({ getItem: () => '{"items":[],"nextNumber":11}' });
  assert.deepEqual(board.items, []);
  assert.equal(board.nextNumber, 11);
  assert.deepEqual(board.types.map(type => type.name), ['Milestone', 'Epic', 'Task', 'Bug']);
  assert.equal(loadBoard({ getItem: () => '{' }).items.length, 8);
});

test('legacy snapshots keep their item IDs, types and positions and get an empty custom field map', () => {
  const item = { id: 'old', number: 11, type: 'Task', x: -24, y: 100 };
  const snapshots = new Map([['accelerate.project-tree.v1', JSON.stringify({ items: [item], nextNumber: 12 })]]);
  const storage = { getItem: key => snapshots.get(key) ?? null };
  const board = loadBoard(storage);
  assert.deepEqual(board.items, [{ ...item, customValues: {} }]);
  assert.equal(board.types.find(type => type.id === item.type).name, 'Task');
  assert.equal(board.nextNumber, 12);
  assert.equal(STORAGE_KEY, 'accelerate.workbranch.v1');
  snapshots.set(STORAGE_KEY, '{"items":[],"nextNumber":13}');
  assert.deepEqual(loadBoard(storage).items, []);
});

test('custom types and item values survive a reload', () => {
  const board = fixture();
  board.types.push({ ...board.types[0], id: 'story-id', name: 'Story' });
  board.items[0] = { ...board.items[0], type: 'story-id', customValues: { estimate: '0' } };
  assert.deepEqual(loadBoard({ getItem: () => JSON.stringify(board) }), board);
});
