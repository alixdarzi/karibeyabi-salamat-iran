import assert from 'node:assert/strict';
import test from 'node:test';
import {
  findIranCityByName,
  getIranCitiesForProvince,
  getPopularIranCities,
  inferIranProvinceId,
  IRAN_CITIES,
  IRAN_PROVINCES,
  isKnownIranCityPair,
  matchesIranLocationSelection,
  searchIranCities,
} from '../lib/reference/iran-locations.js';

test('national location reference includes every province and more than 1300 cities', () => {
  assert.equal(IRAN_PROVINCES.length, 31);
  assert.ok(IRAN_CITIES.length >= 1300);
  assert.ok(IRAN_PROVINCES.every((province) => getIranCitiesForProvince(province.id).length > 0));
});

test('major and non-demo cities resolve with their province context', () => {
  const tabriz = findIranCityByName('تبریز');
  const ahvaz = findIranCityByName('اهواز');
  const tehran = findIranCityByName('تهران');
  assert.equal(tabriz?.provinceName, 'آذربایجان شرقی');
  assert.equal(ahvaz?.provinceName, 'خوزستان');
  assert.equal(tehran?.id, 'tehran');
  assert.equal(inferIranProvinceId('رشت'), findIranCityByName('رشت')?.provinceId);
});

test('stable city id and displayed name must belong to the same location', () => {
  const city = findIranCityByName('یزد');
  assert.ok(city);
  assert.equal(isKnownIranCityPair(city.id, 'یزد'), true);
  assert.equal(isKnownIranCityPair(city.id, 'کرمان'), false);
  assert.equal(isKnownIranCityPair('unknown-city', 'یزد'), false);
});

test('city search stays short, prioritizes major matches, and treats a province as context', () => {
  const popular = getPopularIranCities();
  assert.equal(popular[0]?.name, 'تهران');
  assert.ok(popular.length <= 8);

  const rasht = searchIranCities('رش');
  assert.equal(rasht.context, 'city');
  assert.equal(rasht.cities[0]?.name, 'رشت');
  assert.ok(rasht.cities.length <= 7);

  const khuzestan = searchIranCities('خوزستان');
  assert.equal(khuzestan.context, 'province');
  assert.equal(khuzestan.provinceName, 'خوزستان');
  assert.equal(khuzestan.cities[0]?.name, 'اهواز');
  assert.ok(khuzestan.cities.length <= 7);
  assert.ok(khuzestan.cities.every((city) => city.provinceName === 'خوزستان'));
  assert.equal(matchesIranLocationSelection('اهواز', 'استان خوزستان'), true);
  assert.equal(matchesIranLocationSelection('شیراز', 'استان خوزستان'), false);
});

test('city search normalizes Arabic variants and respects selected province', () => {
  const tehran = findIranCityByName('تهران');
  assert.ok(tehran);
  assert.equal(searchIranCities('تهران').cities[0]?.name, 'تهران');
  assert.equal(searchIranCities('كرج').cities[0]?.name, 'کرج');
  assert.ok(searchIranCities('', { provinceId: tehran.provinceId }).cities.every((city) => city.provinceId === tehran.provinceId));
});
