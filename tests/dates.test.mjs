import test from 'node:test';
import assert from 'node:assert/strict';
import {formatDate,parseDate} from '../public/dates.js';
test('dates display as YYYY/MM/DD and only valid calendar dates convert to ISO',()=>{
 assert.equal(formatDate('2027-01-02'),'2027/01/02');
 assert.equal(parseDate('2028/02/29'),'2028-02-29');
 for(const value of ['2027/02/29','2026/04/31','2026/1/02','2026-12-03','2026/13/01',''])assert.equal(parseDate(value),'');
});
