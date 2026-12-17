import { placeLine } from './format';

test('a hostel and building with the same name are said once', () => {
  expect(placeLine('Harini Mens Pg A block', 'Harini Mens Pg A block', '1st Floor'))
    .toBe('Harini Mens Pg A block · 1st Floor');
});

test('genuinely different names are all kept, in order', () => {
  expect(placeLine('Harini Mens PG', 'A block', '1st Floor', 'Room 101', 'Bed A'))
    .toBe('Harini Mens PG · A block · 1st Floor · Room 101 · Bed A');
});

test('blank and missing parts are dropped, not left as stray separators', () => {
  expect(placeLine('Harini Mens PG', null, '  ', '1st Floor')).toBe('Harini Mens PG · 1st Floor');
  expect(placeLine()).toBe('');
});

test('only a repeat of the part just before it is dropped', () => {
  expect(placeLine('A block', '1st Floor', 'A block')).toBe('A block · 1st Floor · A block');
});

test('the repeat is spotted whatever the casing', () => {
  expect(placeLine('Harini mens pg', 'HARINI MENS PG', 'Room 7')).toBe('Harini mens pg · Room 7');
});
