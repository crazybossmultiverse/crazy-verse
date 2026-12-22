import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AREA_COUNT,
  CAR_COUNT,
  CarFleet,
  createMission,
  createPlayer,
  generateArea,
  getAreaConfig,
  updateMission,
  updatePlayer,
} from './world.mjs';

test('provides 50 uniquely named areas', () => {
  const names = new Set();
  for (let index = 0; index < AREA_COUNT; index += 1) {
    names.add(getAreaConfig(index).name);
  }
  assert.equal(AREA_COUNT, 50);
  assert.equal(names.size, AREA_COUNT);
  assert.throws(() => getAreaConfig(AREA_COUNT), RangeError);
});

test('generates deterministic areas with roads, buildings, and parks', () => {
  const first = generateArea(7);
  const second = generateArea(7);
  assert.deepEqual(first, second);
  assert.equal(first.verticalRoads.length, 21);
  assert.equal(first.horizontalRoads.length, 21);
  assert.ok(first.buildings.length > 0);
  assert.ok(first.parks.length > 0);
});

test('creates a fleet of 20,000 cars by default', () => {
  const area = generateArea(0);
  const fleet = new CarFleet(area);
  assert.equal(CAR_COUNT, 20000);
  assert.equal(fleet.count, CAR_COUNT);
  assert.equal(fleet.x.length, CAR_COUNT);
  assert.equal(fleet.y.length, CAR_COUNT);
  assert.equal(fleet.direction.length, CAR_COUNT);
  assert.ok(fleet.x.every((x) => x >= 0 && x <= area.size));
  assert.ok(fleet.y.every((y) => y >= 0 && y <= area.size));
});

test('wraps traffic at area boundaries', () => {
  const area = generateArea(0);
  const fleet = new CarFleet(area, 1);
  fleet.x[0] = area.size - 1;
  fleet.y[0] = 100;
  fleet.direction[0] = 0;
  fleet.speed[0] = 100;
  fleet.update(0.1);
  assert.ok(fleet.x[0] >= 0 && fleet.x[0] < 10);
});

test('accelerates and moves the player', () => {
  const area = generateArea(0);
  const player = createPlayer();
  const startX = player.x;
  for (let frame = 0; frame < 10; frame += 1) {
    updatePlayer(player, { forward: true }, 0.1, area);
  }
  assert.ok(player.speed > 0);
  assert.ok(player.x > startX);
});

test('awards score for reaching a mission marker', () => {
  const area = generateArea(0);
  const mission = createMission(area);
  const target = mission.markers[0];
  const player = { x: target.x, y: target.y };
  updateMission(mission, player, 0.1);
  assert.equal(mission.score, 100);
  assert.equal(mission.deliveries, 1);
  assert.equal(mission.current, 1);
});
