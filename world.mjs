export const AREA_COUNT = 50;
export const CAR_COUNT = 20000;
export const WORLD_SIZE = 6000;
export const ROAD_SPACING = 300;
export const ROAD_WIDTH = 72;

const PREFIXES = [
  'Neon',
  'Sunset',
  'Metro',
  'Cyber',
  'Rust',
  'Crystal',
  'Desert',
  'Harbor',
  'Skyline',
  'Shadow',
];

const SUFFIXES = ['District', 'Heights', 'Bay', 'City', 'Crossing'];

const PALETTES = [
  {
    ground: '#101b16',
    road: '#242a30',
    lane: '#f6d365',
    buildings: ['#26343a', '#2e3d44', '#35464e'],
    park: '#1d4a35',
    accent: '#7cff00',
  },
  {
    ground: '#2a1820',
    road: '#302830',
    lane: '#ffd84d',
    buildings: ['#49313a', '#543842', '#5e4048'],
    park: '#3d4a2a',
    accent: '#ff8c42',
  },
  {
    ground: '#101c26',
    road: '#26313a',
    lane: '#9ad7ff',
    buildings: ['#263b4a', '#2d4554', '#35505f'],
    park: '#174a3c',
    accent: '#5db9ff',
  },
  {
    ground: '#171322',
    road: '#292438',
    lane: '#ff6bd6',
    buildings: ['#352a4a', '#403354', '#4b3b60'],
    park: '#263f3a',
    accent: '#ff5ddb',
  },
  {
    ground: '#251a14',
    road: '#342a25',
    lane: '#ffd84d',
    buildings: ['#46352c', '#523e32', '#5e4738'],
    park: '#3f4a28',
    accent: '#ff8c42',
  },
  {
    ground: '#141b26',
    road: '#273142',
    lane: '#b8f1ff',
    buildings: ['#2c3b52', '#344760', '#3d526d'],
    park: '#1d4a4a',
    accent: '#8be9fd',
  },
  {
    ground: '#2b2114',
    road: '#3a3025',
    lane: '#ffe8a3',
    buildings: ['#55432e', '#624e35', '#6f593d'],
    park: '#4a4a26',
    accent: '#ffd84d',
  },
  {
    ground: '#101f24',
    road: '#24343a',
    lane: '#d7f9ff',
    buildings: ['#2b414a', '#334d57', '#3c5863'],
    park: '#1c4a3a',
    accent: '#5de4ff',
  },
  {
    ground: '#171a24',
    road: '#292e3a',
    lane: '#ffd84d',
    buildings: ['#343b4c', '#3d4559', '#474f63'],
    park: '#294a35',
    accent: '#a7ff5e',
  },
  {
    ground: '#12141a',
    road: '#22262e',
    lane: '#c7d2ff',
    buildings: ['#292f3a', '#323946', '#3b4352'],
    park: '#203d32',
    accent: '#9d7bff',
  },
];

export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function createRng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

export function getAreaConfig(index) {
  if (!Number.isInteger(index) || index < 0 || index >= AREA_COUNT) {
    throw new RangeError(`Area index must be between 0 and ${AREA_COUNT - 1}`);
  }
  return {
    id: index,
    name: `${PREFIXES[Math.floor(index / SUFFIXES.length)]} ${SUFFIXES[index % SUFFIXES.length]}`,
    seed: (0xc0ffee + index * 7919) >>> 0,
    palette: PALETTES[index % PALETTES.length],
  };
}

export function generateArea(index) {
  const config = getAreaConfig(index);
  const rng = createRng(config.seed);
  const size = WORLD_SIZE;
  const verticalRoads = [];
  const horizontalRoads = [];
  const buildings = [];
  const parks = [];

  for (let position = 0; position <= size; position += ROAD_SPACING) {
    verticalRoads.push(position);
    horizontalRoads.push(position);
  }

  for (let blockX = 0; blockX < size; blockX += ROAD_SPACING) {
    for (let blockY = 0; blockY < size; blockY += ROAD_SPACING) {
      const x = blockX + ROAD_WIDTH / 2 + 18;
      const y = blockY + ROAD_WIDTH / 2 + 18;
      const width = ROAD_SPACING - ROAD_WIDTH - 36;
      const height = ROAD_SPACING - ROAD_WIDTH - 36;

      if (rng() < 0.16) {
        const trees = [];
        const treeCount = 3 + Math.floor(rng() * 4);
        for (let tree = 0; tree < treeCount; tree += 1) {
          trees.push({
            x: x + 20 + rng() * (width - 40),
            y: y + 20 + rng() * (height - 40),
            radius: 10 + rng() * 10,
          });
        }
        parks.push({ x, y, width, height, trees });
      } else {
        const inset = 8 + rng() * 22;
        buildings.push({
          x: x + inset,
          y: y + inset,
          width: width - inset * 2,
          height: height - inset * 2,
          tone: Math.floor(rng() * config.palette.buildings.length),
        });
      }
    }
  }

  return {
    ...config,
    size,
    verticalRoads,
    horizontalRoads,
    buildings,
    parks,
  };
}

export function createPlayer() {
  return {
    x: ROAD_SPACING,
    y: ROAD_SPACING,
    angle: 0,
    speed: 0,
    radius: 18,
  };
}

export function circleIntersectsRect(centerX, centerY, radius, rect) {
  const nearestX = clamp(centerX, rect.x, rect.x + rect.width);
  const nearestY = clamp(centerY, rect.y, rect.y + rect.height);
  const deltaX = centerX - nearestX;
  const deltaY = centerY - nearestY;
  return deltaX * deltaX + deltaY * deltaY < radius * radius;
}

export function updatePlayer(player, input, dt, area) {
  const previousX = player.x;
  const previousY = player.y;

  if (input.forward) {
    player.speed += 300 * dt;
  } else if (input.backward) {
    player.speed -= 240 * dt;
  } else {
    player.speed *= Math.exp(-2.2 * dt);
  }

  if (input.brake) {
    player.speed *= Math.exp(-7 * dt);
  }

  player.speed = clamp(player.speed, -140, 420);

  const steering = (input.left ? -1 : 0) + (input.right ? 1 : 0);
  if (steering !== 0 && Math.abs(player.speed) > 2) {
    const direction = Math.sign(player.speed);
    player.angle += steering * direction * 2.5 * dt * Math.min(1, Math.abs(player.speed) / 140);
  }

  player.x += Math.cos(player.angle) * player.speed * dt;
  player.y += Math.sin(player.angle) * player.speed * dt;

  let collided = false;
  if (
    player.x < player.radius ||
    player.x > area.size - player.radius ||
    player.y < player.radius ||
    player.y > area.size - player.radius
  ) {
    player.x = clamp(player.x, player.radius, area.size - player.radius);
    player.y = clamp(player.y, player.radius, area.size - player.radius);
    collided = true;
  }

  if (!collided) {
    for (const building of area.buildings) {
      if (circleIntersectsRect(player.x, player.y, player.radius, building)) {
        collided = true;
        break;
      }
    }
  }

  if (collided) {
    player.x = previousX;
    player.y = previousY;
    player.speed *= -0.2;
  }

  return player;
}

export class CarFleet {
  constructor(area, count = CAR_COUNT) {
    if (!Number.isInteger(count) || count < 0) {
      throw new RangeError('Car count must be a non-negative integer');
    }
    this.area = area;
    this.count = count;
    this.size = area.size;
    this.x = new Float32Array(count);
    this.y = new Float32Array(count);
    this.speed = new Float32Array(count);
    this.direction = new Uint8Array(count);
    this.colorIndex = new Uint8Array(count);

    const rng = createRng((area.seed ^ 0x9e3779b9) >>> 0);
    const roadCount = area.verticalRoads.length;

    for (let index = 0; index < count; index += 1) {
      const vertical = rng() < 0.5;
      const direction = vertical ? (rng() < 0.5 ? 1 : 3) : (rng() < 0.5 ? 0 : 2);
      const roads = vertical ? area.verticalRoads : area.horizontalRoads;
      const roadIndex = 1 + Math.floor(rng() * (roadCount - 2));
      const road = roads[roadIndex];
      const along = rng() * area.size;

      if (vertical) {
        this.x[index] = road + (direction === 1 ? 14 : -14);
        this.y[index] = along;
      } else {
        this.x[index] = along;
        this.y[index] = road + (direction === 0 ? 14 : -14);
      }

      this.speed[index] = 90 + rng() * 130;
      this.direction[index] = direction;
      this.colorIndex[index] = Math.floor(rng() * 7);
    }
  }

  update(dt) {
    for (let index = 0; index < this.count; index += 1) {
      const distance = this.speed[index] * dt;
      switch (this.direction[index]) {
        case 0:
          this.x[index] += distance;
          if (this.x[index] > this.size) this.x[index] %= this.size;
          break;
        case 1:
          this.y[index] += distance;
          if (this.y[index] > this.size) this.y[index] %= this.size;
          break;
        case 2:
          this.x[index] -= distance;
          if (this.x[index] < 0) this.x[index] = (this.x[index] % this.size + this.size) % this.size;
          break;
        case 3:
          this.y[index] -= distance;
          if (this.y[index] < 0) this.y[index] = (this.y[index] % this.size + this.size) % this.size;
          break;
        default:
          break;
      }
    }
  }

  forEachVisible(bounds, callback) {
    const margin = 40;
    for (let index = 0; index < this.count; index += 1) {
      const x = this.x[index];
      const y = this.y[index];
      if (
        x >= bounds.minX - margin &&
        x <= bounds.maxX + margin &&
        y >= bounds.minY - margin &&
        y <= bounds.maxY + margin
      ) {
        callback(index, x, y, this.direction[index], this.colorIndex[index]);
      }
    }
  }
}

export function createMission(area, seed = (area.seed + 101) >>> 0) {
  const rng = createRng(seed);
  const markers = [];
  const used = new Set();
  const roadCount = area.verticalRoads.length;

  while (markers.length < 3) {
    const roadX = 1 + Math.floor(rng() * (roadCount - 2));
    const roadY = 1 + Math.floor(rng() * (roadCount - 2));
    const key = `${roadX}:${roadY}`;
    const x = area.verticalRoads[roadX];
    const y = area.horizontalRoads[roadY];

    if (used.has(key) || Math.hypot(x - ROAD_SPACING, y - ROAD_SPACING) < 600) {
      continue;
    }

    used.add(key);
    markers.push({ x, y });
  }

  return {
    markers,
    current: 0,
    timeLeft: 90,
    score: 0,
    deliveries: 0,
  };
}

export function updateMission(mission, player, dt) {
  mission.timeLeft -= dt;
  const target = mission.markers[mission.current];

  if (Math.hypot(player.x - target.x, player.y - target.y) < 90) {
    mission.score += 100;
    mission.deliveries += 1;
    mission.current = (mission.current + 1) % mission.markers.length;
    mission.timeLeft = Math.min(120, mission.timeLeft + 25);
  }

  if (mission.timeLeft <= 0) {
    mission.timeLeft = 90;
    mission.current = 0;
  }

  return mission;
}
