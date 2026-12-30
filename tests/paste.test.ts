import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pastedImage, pickSlot } from '../lib/paste.ts';

const img = new File(['x'], 'image.png', { type: 'image/png' }), txt = new File(['x'], 'a.txt', { type: 'text/plain' });
test('اللصق: الصورة بس، والنص بيفضل نص وهو بيكتب', () => {
  assert.equal(pastedImage({ types: ['Files'], files: [txt, img] }, true), img);
  assert.equal(pastedImage({ types: ['text/plain', 'Files'], files: [img] }, true), null);
  assert.equal(pastedImage({ types: ['text/plain', 'Files'], files: [img] }, false), img);
  assert.equal(pastedImage({ types: ['text/plain'], files: [] }, false), null);
  assert.equal(pastedImage({ types: ['Files'], files: [txt] }, false), null);
});
test('اللصق: الصورة بتروح للخانة الصح، ومبترفعش لوحدها من غير سؤال', () => {
  const s = (name: string, target = '1', auto = true) => ({ name, target, auto }), a = s('التفعيل'), b = s('التحويل'), f = s('السحب', 'form', false);
  assert.deepEqual(pickSlot([a, b], b), { go: b });
  assert.deepEqual(pickSlot([f], undefined), { go: f });
  assert.deepEqual(pickSlot([a], undefined), { ask: [a] });
  assert.deepEqual(pickSlot([a, b], undefined), { ask: [a, b] });
  assert.equal(pickSlot([a, s('التحويل', '2')], undefined), 'hint'); // إعلانين مختلفين
  assert.equal(pickSlot([], undefined), null);
});
