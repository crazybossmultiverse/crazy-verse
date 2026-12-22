import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { parseGlb, flattenScene } = require('./glb.js');

test('parses the 15-city world GLB', () => {
  const { json, bin } = parseGlb(fs.readFileSync('15_large_city_maps_one_world.glb'));
  const { cars, drawObjects, totalTriangles } = flattenScene(json, bin);

  assert.equal(cars.length, 0);
  assert.equal(drawObjects.length, 18);
  assert.equal(totalTriangles, 768140);
  assert.ok(drawObjects.every((object) => object.carIndex === -1));
  assert.ok(drawObjects.some((object) => object.name === 'ground'));
  assert.ok(drawObjects.some((object) => object.name === 'road'));
  assert.ok(drawObjects.some((object) => object.name === 'glass'));
});
