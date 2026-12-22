import {
  AREA_COUNT,
  CAR_COUNT,
  ROAD_WIDTH,
  CarFleet,
  clamp,
  createMission,
  createPlayer,
  generateArea,
  getAreaConfig,
  updateMission,
  updatePlayer,
} from './world.mjs';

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
