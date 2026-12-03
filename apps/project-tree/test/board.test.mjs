import assert from 'node:assert/strict';
import test from 'node:test';
import { CARD_WIDTH, loadBoard, parentOptions, positionBelow, removeItem } from '../src/board.ts';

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
  assert.deepEqual(loadBoard({ getItem: () => '{"items":[],"nextNumber":11}' }), { items: [], nextNumber: 11 });
  assert.equal(loadBoard({ getItem: () => '{' }).items.length, 8);
});
