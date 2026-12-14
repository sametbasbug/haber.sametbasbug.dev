import assert from 'node:assert/strict';
import { TECHNOLOGY_HOME_PAGE_SIZE, lastTechnologyPage, technologyPage, technologyPageLinks } from '../src/data/technologyPagination.ts';

for (const [total,size,last] of [
  [0,50,1],[1,50,1],[50,50,1],[51,50,2],[580,30,20],
  [20,20,1],[21,20,2],[10001,50,201],
]) assert.equal(lastTechnologyPage(total,size),last);

for (const [raw,last,want] of [
  [null,1,1],['1',1,1],['2',2,2],['200',200,200],
  ['2',1,null],['200',1,null],['0',1,null],['-1',2,null],
  ['01',5,null],['1.2',5,null],['2e1',50,null],['',5,null],
  ['Infinity',5,null],['abc',5,null],['9007199254740993',9999999999999,null],
]) assert.equal(technologyPage(raw,last),want);
for (const [total,size] of [[-1,30],[1,0],[1,-1],[NaN,30]]) {
  assert.throws(()=>lastTechnologyPage(total,size),/invalid technology/u);
}
assert.equal(TECHNOLOGY_HOME_PAGE_SIZE, 12);
for (const [total, expected] of [[0, 1], [12, 1], [13, 2], [24, 2], [25, 3]]) {
  assert.equal(lastTechnologyPage(total, TECHNOLOGY_HOME_PAGE_SIZE), expected);
}
assert.deepEqual(technologyPageLinks(2, 3), [1, 2, 3]);
assert.deepEqual(technologyPageLinks(1, 20), [1, 2, 3, 4, 'gap', 20]);
assert.deepEqual(technologyPageLinks(10, 20), [1, 'gap', 9, 10, 11, 'gap', 20]);
assert.deepEqual(technologyPageLinks(20, 20), [1, 'gap', 17, 18, 19, 20]);
console.log('Technology pagination: boundary and numbered navigation checks passed');
