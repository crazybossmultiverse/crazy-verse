const AREA_COUNT = 50;
const CAR_COUNT = 20000;
const WORLD_SIZE = 6000;
const ROAD_SPACING = 300;
const ROAD_WIDTH = 72;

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

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function createRng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function getAreaConfig(index) {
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

function generateArea(index) {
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

function createPlayer() {
  return {
    x: ROAD_SPACING,
    y: ROAD_SPACING,
    angle: 0,
    speed: 0,
    radius: 18,
  };
}

function circleIntersectsRect(centerX, centerY, radius, rect) {
  const nearestX = clamp(centerX, rect.x, rect.x + rect.width);
  const nearestY = clamp(centerY, rect.y, rect.y + rect.height);
  const deltaX = centerX - nearestX;
  const deltaY = centerY - nearestY;
  return deltaX * deltaX + deltaY * deltaY < radius * radius;
}

function updatePlayer(player, input, dt, area) {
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

class CarFleet {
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

function createMission(area, seed = (area.seed + 101) >>> 0) {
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

function updateMission(mission, player, dt) {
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

const CAR_COLORS = ['#ff5d5d', '#5db9ff', '#ffd84d', '#f4f4f4', '#9b7bff', '#7cff00', '#ff8c42'];

const canvas = document.querySelector('#game');
const context = canvas.getContext('2d');
const minimap = document.querySelector('#minimap');
const minimapContext = minimap.getContext('2d');
const areaSelect = document.querySelector('#area-select');
const areaName = document.querySelector('#area-name');
const carCount = document.querySelector('#car-count');
const speedLabel = document.querySelector('#speed');
const missionDistance = document.querySelector('#mission-distance');
const missionTime = document.querySelector('#mission-time');
const missionScore = document.querySelector('#mission-score');
const toast = document.querySelector('#toast');

const view = { width: 0, height: 0, dpr: 1 };
const camera = { x: 0, y: 0 };
const input = { forward: false, backward: false, left: false, right: false, brake: false };

let areaIndex = 0;
let area;
let fleet;
let player;
let mission;
let lastTime = performance.now();
let toastTimer;

for (let index = 0; index < AREA_COUNT; index += 1) {
  const option = document.createElement('option');
  option.value = String(index);
  option.textContent = `${String(index + 1).padStart(2, '0')} · ${getAreaConfig(index).name}`;
  areaSelect.append(option);
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('visible'), 2200);
}

function resize() {
  view.width = window.innerWidth;
  view.height = window.innerHeight;
  view.dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(view.width * view.dpr);
  canvas.height = Math.floor(view.height * view.dpr);
  canvas.style.width = `${view.width}px`;
  canvas.style.height = `${view.height}px`;
}

function loadArea(index) {
  areaIndex = (index + AREA_COUNT) % AREA_COUNT;
  area = generateArea(areaIndex);
  fleet = new CarFleet(area, CAR_COUNT);
  player = createPlayer();
  mission = createMission(area);
  areaSelect.value = String(areaIndex);
  areaName.textContent = area.name;
  carCount.textContent = fleet.count.toLocaleString();
  showToast(`Area ${areaIndex + 1} / ${AREA_COUNT}: ${area.name}`);
}

function resetInput() {
  for (const control of Object.keys(input)) {
    input[control] = false;
  }
}

const keyControls = {
  ArrowUp: 'forward',
  KeyW: 'forward',
  ArrowDown: 'backward',
  KeyS: 'backward',
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  Space: 'brake',
};

window.addEventListener('keydown', (event) => {
  const control = keyControls[event.code];
  if (control) {
    input[control] = true;
    event.preventDefault();
  }
  if (event.code === 'KeyR') {
    player = createPlayer();
    showToast('Vehicle reset');
  }
});

window.addEventListener('keyup', (event) => {
  const control = keyControls[event.code];
  if (control) {
    input[control] = false;
    event.preventDefault();
  }
});

window.addEventListener('blur', resetInput);
window.addEventListener('resize', resize);
areaSelect.addEventListener('change', () => loadArea(Number(areaSelect.value)));

document.querySelectorAll('[data-control]').forEach((button) => {
  const control = button.dataset.control;
  const release = () => {
    input[control] = false;
  };
  button.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    input[control] = true;
    button.setPointerCapture(event.pointerId);
  });
  button.addEventListener('pointerup', release);
  button.addEventListener('pointercancel', release);
  button.addEventListener('lostpointercapture', release);
});

function updateCamera() {
  if (area.size <= view.width) {
    camera.x = (area.size - view.width) / 2;
  } else {
    camera.x = clamp(player.x - view.width / 2, 0, area.size - view.width);
  }

  if (area.size <= view.height) {
    camera.y = (area.size - view.height) / 2;
  } else {
    camera.y = clamp(player.y - view.height / 2, 0, area.size - view.height);
  }
}

function isVisible(x, y, width, height) {
  return (
    x + width >= camera.x &&
    x <= camera.x + view.width &&
    y + height >= camera.y &&
    y <= camera.y + view.height
  );
}

function drawMission(now) {
  const target = mission.markers[mission.current];
  const pulse = 1 + Math.sin(now / 180) * 0.12;
  context.save();
  context.strokeStyle = area.palette.accent;
  context.lineWidth = 4;
  context.beginPath();
  context.arc(target.x, target.y, 54 * pulse, 0, Math.PI * 2);
  context.stroke();
  context.fillStyle = area.palette.accent;
  context.fillRect(target.x - 14, target.y - 14, 28, 28);
  context.fillStyle = '#10151a';
  context.fillRect(target.x - 8, target.y - 8, 16, 16);
  context.restore();
}

function drawPlayer() {
  context.save();
  context.translate(player.x, player.y);
  context.rotate(player.angle);
  context.fillStyle = 'rgba(0, 0, 0, 0.4)';
  context.fillRect(-18, -9, 44, 26);
  context.fillStyle = '#7cff00';
  context.fillRect(-21, -12, 42, 24);
  context.fillStyle = '#10151a';
  context.fillRect(-4, -10, 14, 20);
  context.fillStyle = '#f4f4f4';
  context.fillRect(15, -8, 4, 6);
  context.fillRect(15, 2, 4, 6);
  context.restore();
}

function updateHud() {
  const target = mission.markers[mission.current];
  const distance = Math.round(Math.hypot(player.x - target.x, player.y - target.y));
  speedLabel.textContent = `${Math.round(Math.abs(player.speed) * 0.45)} km/h`;
  missionDistance.textContent = `${distance.toLocaleString()} m`;
  missionTime.textContent = `${Math.max(0, Math.ceil(mission.timeLeft))} s`;
  missionScore.textContent = `${mission.score.toLocaleString()} pts · ${mission.deliveries} deliveries`;
}

function renderMinimap() {
  const size = minimap.width;
  const scale = size / area.size;
  minimapContext.clearRect(0, 0, size, size);
  minimapContext.fillStyle = area.palette.ground;
  minimapContext.fillRect(0, 0, size, size);
  minimapContext.strokeStyle = area.palette.road;
  minimapContext.lineWidth = 1;
  minimapContext.beginPath();
  for (const x of area.verticalRoads) {
    minimapContext.moveTo(x * scale, 0);
    minimapContext.lineTo(x * scale, size);
  }
  for (const y of area.horizontalRoads) {
    minimapContext.moveTo(0, y * scale);
    minimapContext.lineTo(size, y * scale);
  }
  minimapContext.stroke();

  minimapContext.fillStyle = '#f4f4f4';
  for (let index = 0; index < fleet.count; index += 250) {
    minimapContext.fillRect(fleet.x[index] * scale, fleet.y[index] * scale, 1.5, 1.5);
  }

  const target = mission.markers[mission.current];
  minimapContext.fillStyle = area.palette.accent;
  minimapContext.beginPath();
  minimapContext.arc(target.x * scale, target.y * scale, 4, 0, Math.PI * 2);
  minimapContext.fill();

  minimapContext.fillStyle = '#ffffff';
  minimapContext.beginPath();
  minimapContext.arc(player.x * scale, player.y * scale, 3, 0, Math.PI * 2);
  minimapContext.fill();
}

function render(now) {
  context.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
  context.clearRect(0, 0, view.width, view.height);
  updateCamera();

  context.save();
  context.translate(-camera.x, -camera.y);
  context.fillStyle = area.palette.ground;
  context.fillRect(0, 0, area.size, area.size);

  for (const park of area.parks) {
    if (!isVisible(park.x, park.y, park.width, park.height)) continue;
    context.fillStyle = area.palette.park;
    context.fillRect(park.x, park.y, park.width, park.height);
    context.fillStyle = 'rgba(255, 255, 255, 0.08)';
    for (const tree of park.trees) {
      context.beginPath();
      context.arc(tree.x, tree.y, tree.radius, 0, Math.PI * 2);
      context.fill();
    }
  }

  context.fillStyle = area.palette.road;
  for (const x of area.verticalRoads) {
    context.fillRect(x - ROAD_WIDTH / 2, 0, ROAD_WIDTH, area.size);
  }
  for (const y of area.horizontalRoads) {
    context.fillRect(0, y - ROAD_WIDTH / 2, area.size, ROAD_WIDTH);
  }

  context.strokeStyle = area.palette.lane;
  context.lineWidth = 2;
  context.setLineDash([22, 22]);
  context.beginPath();
  for (const x of area.verticalRoads) {
    context.moveTo(x, 0);
    context.lineTo(x, area.size);
  }
  for (const y of area.horizontalRoads) {
    context.moveTo(0, y);
    context.lineTo(area.size, y);
  }
  context.stroke();
  context.setLineDash([]);

  for (const building of area.buildings) {
    if (!isVisible(building.x, building.y, building.width, building.height)) continue;
    context.fillStyle = area.palette.buildings[building.tone];
    context.fillRect(building.x, building.y, building.width, building.height);
    context.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    context.lineWidth = 2;
    context.strokeRect(building.x, building.y, building.width, building.height);
  }

  fleet.forEachVisible(
    { minX: camera.x, maxX: camera.x + view.width, minY: camera.y, maxY: camera.y + view.height },
    (index, x, y, direction, colorIndex) => {
      const vertical = direction === 1 || direction === 3;
      const width = vertical ? 16 : 30;
      const height = vertical ? 30 : 16;
      context.fillStyle = 'rgba(0, 0, 0, 0.35)';
      context.fillRect(x - width / 2 + 3, y - height / 2 + 3, width, height);
      context.fillStyle = CAR_COLORS[colorIndex];
      context.fillRect(x - width / 2, y - height / 2, width, height);
      context.fillStyle = 'rgba(255, 255, 255, 0.45)';
      if (vertical) {
        context.fillRect(x - 5, y - 6, 10, 5);
      } else {
        context.fillRect(x + 6, y - 5, 5, 10);
      }
    },
  );

  drawMission(now);
  drawPlayer();
  context.restore();

  updateHud();
  renderMinimap();
}

function frame(now) {
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;
  fleet.update(dt);
  updatePlayer(player, input, dt, area);
  updateMission(mission, player, dt);
  render(now);
  requestAnimationFrame(frame);
}

resize();
loadArea(0);
requestAnimationFrame(frame);
