import assert from 'node:assert/strict';
import test from 'node:test';
import { expireUnit, forecastBucket, forecastShifts } from '../src/lib/board';
import { demoSeed } from '../src/server/seed';
import { projectUnit } from '../src/server/availability';

test('the browser hides expired positive counts without a network response',()=>{
  const now=Date.parse('2026-11-28T07:00:00Z');
  const demo=demoSeed(now);
  const original=projectUnit(demo,demo.units[0],now);
  assert.equal(expireUnit(original,now).status,'available');
  const expired=expireUnit(original,now+60*60_000);
  assert.equal(expired.status,'stale');
  assert.equal(expired.ready,null);
});
test('Dhaka forecast shifts use local boundaries and count each window once',()=>{
  const now=Date.parse('2026-11-28T07:00:00Z');
  const groups=forecastShifts(now,[6,14,22]);
  assert.equal(new Date(groups[0].start).toISOString(),'2026-11-28T08:00:00.000Z');
  assert.equal(forecastBucket(groups[0].start,groups[0].end,groups),'next');
  assert.equal(forecastBucket(groups[0].start,groups[0].end+100,groups),'ranges');
  const tonight=forecastShifts(Date.parse('2026-11-28T17:00:00Z'),[6,14,22]);
  assert.equal(tonight.filter(g=>g.start===tonight[0].start).length,1);
});
