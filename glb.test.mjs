import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { parseGlb, flattenScene } = require('./glb.js');

test('parses and flattens all 100 cars from the GLB', () => {
  const { json, bin } = parseGlb(fs.readFileSync('100_cars.glb'));
  const { cars, drawObjects, totalTriangles } = flattenScene(json, bin);

  assert.equal(cars.length, 100);
  assert.equal(drawObjects.length, 700);
  assert.equal(totalTriangles, 955840);
  assert.equal(new Set(cars.map((car) => car.name)).size, 100);
  assert.equal(cars[0].name, 'car_001_sedan_yellow');
  assert.deepEqual(cars[0].position, [0, 0, 0]);
  assert.deepEqual(cars[1].position, [7, 0, 0]);
  assert.equal(cars[0].drawObjects.length, 7);
  assert.ok(cars[0].drawObjects[0].positions.length > 0);
  assert.ok(cars[0].drawObjects[0].normals.length > 0);
  assert.ok(cars[0].drawObjects[0].indices instanceof Uint32Array);
});
