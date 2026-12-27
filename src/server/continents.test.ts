import { describe, expect, it } from 'vitest';
import { continentOf } from './continents';

describe('continentOf', () => {
  it.each([
    ['London', 51.5, -0.1, 'europe'],
    ['Reykjanes, Iceland', 63.9, -22.4, 'europe'],
    ['Crete', 35.2, 25.1, 'europe'],
    ['Moscow', 55.8, 37.6, 'europe'],
    ['Cairo', 30, 31.2, 'africa'],
    ['Tunis', 36.8, 10.2, 'africa'],
    ['Canary Islands', 28.3, -16.6, 'africa'],
    ['Tehran', 35.7, 51.4, 'asia'],
    ['Tokyo', 35.7, 139.7, 'asia'],
    ['Off Kamchatka', 52.5, 160.4, 'asia'],
    ['Jakarta', -6.2, 106.8, 'asia'],
    ['Manila', 14.6, 121, 'asia'],
    ['Attu, across the date line', 52.9, 173.2, 'north-america'],
    ['Adak, Alaska', 51.9, -176.6, 'north-america'],
    ['Puerto Rico', 18.2, -66.5, 'north-america'],
    ['Off northern California', 40.4, -125, 'north-america'],
    ['Hawaii', 19.4, -155.3, 'oceania'],
    ['Tonga', -21.2, -175.2, 'oceania'],
    ['Guam', 13.4, 144.8, 'oceania'],
    ['Wellington', -41.3, 174.8, 'oceania'],
    ['Off central Chile', -33, -72.5, 'south-america'],
    ['Quito', -0.2, -78.5, 'south-america'],
    ['Caracas', 10.5, -66.9, 'south-america'],
    ['Deception Island', -62.97, -60.65, 'antarctica'],
  ])('%s', (_name, lat, lon, continent) => {
    expect(continentOf({ lat, lon })).toBe(continent);
  });
});
