(() => {
  const canvas = document.querySelector('#glcanvas');
  const statusElement = document.querySelector('#status');
  const carsInput = document.querySelector('#cars-input');
  const mapsInput = document.querySelector('#maps-input');
  const mapSelect = document.querySelector('#map-select');
  const playerCarSelect = document.querySelector('#player-car-select');
  const questList = document.querySelector('#quest-list');
  const mapName = document.querySelector('#map-name');
  const questName = document.querySelector('#quest-name');
  const questDistance = document.querySelector('#quest-distance');
  const speedLabel = document.querySelector('#speed');
  const scoreLabel = document.querySelector('#score');
  const interactButton = document.querySelector('#interact');
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false });

  if (!gl) {
    statusElement.textContent = 'WebGL2 is not available in this browser.';
    return;
  }

  const utils = window.GlbUtils;
  if (!utils) {
    statusElement.textContent = 'Failed to load the GLB parser.';
    return;
  }

  const { parseGlb, flattenScene, mat4Identity, mat4Multiply } = utils;
  const identity = mat4Identity();
  const zUpToYUp = new Float32Array([
    1, 0, 0, 0,
    0, 0, -1, 0,
    0, 1, 0, 0,
    0, 0, 0, 1,
  ]);
  const mapColumns = 5;
  const mapRows = 3;
  const mapSpacing = 340;
  const mapHalfSize = 150;
  const cameraFar = 5000;

  let cars = [];
  let mapObjects = [];
  let maps = [];
  let currentMap = 0;
  let playerCarIndex = 0;
  let quests = [];
  let score = 0;
  let carsLoaded = false;
  let mapsLoaded = false;
  let program;
  let uniforms;
  let groundVao;
  let boxVao;
  let lastTime = performance.now();

  const player = { x: 0, z: 0, angle: 0, speed: 0 };
  const input = { forward: false, backward: false, left: false, right: false, brake: false };
  const aiCars = [];

  const vertexSource = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
uniform mat4 uViewProjection;
uniform mat4 uModel;
uniform mat3 uNormalMatrix;
out vec3 vWorldPosition;
out vec3 vNormal;
void main() {
  vec4 world = uModel * vec4(aPosition, 1.0);
  vWorldPosition = world.xyz;
  vNormal = normalize(uNormalMatrix * aNormal);
  gl_Position = uViewProjection * world;
}`;

  const fragmentSource = `#version 300 es
precision highp float;
in vec3 vWorldPosition;
in vec3 vNormal;
uniform vec3 uBaseColor;
uniform vec3 uCameraPosition;
uniform float uMetallic;
uniform float uRoughness;
uniform float uHighlight;
uniform float uGrid;
out vec4 outColor;
float gridLine(vec2 coordinate, float spacing) {
  vec2 scaled = coordinate / spacing;
  vec2 grid = abs(fract(scaled - 0.5) - 0.5) / fwidth(scaled);
  return 1.0 - min(min(grid.x, grid.y), 1.0);
}
void main() {
  vec3 normal = normalize(vNormal);
  if (!gl_FrontFacing) normal = -normal;
  vec3 lightDirection = normalize(vec3(0.45, 0.85, 0.35));
  vec3 viewDirection = normalize(uCameraPosition - vWorldPosition);
  vec3 halfDirection = normalize(lightDirection + viewDirection);
  float diffuse = max(dot(normal, lightDirection), 0.0);
  float shininess = mix(16.0, 256.0, 1.0 - uRoughness);
  float specular = pow(max(dot(normal, halfDirection), 0.0), shininess);
  vec3 ambient = vec3(0.16, 0.18, 0.22);
  vec3 color = uBaseColor * (ambient + diffuse * 0.85);
  color += vec3(specular) * mix(0.25, 1.0, uMetallic);
  float fresnel = pow(1.0 - max(dot(normal, viewDirection), 0.0), 3.0);
  color += fresnel * 0.12;
  if (uGrid > 0.5) {
    float minor = gridLine(vWorldPosition.xz, 1.0);
    float major = gridLine(vWorldPosition.xz, 7.0);
    vec3 ground = vec3(0.055, 0.065, 0.08);
    color = ground + vec3(0.12, 0.16, 0.20) * minor + vec3(0.25, 0.35, 0.45) * major;
  }
  if (uHighlight > 0.5) color = mix(color, vec3(1.0, 0.55, 0.12), 0.35);
  color = color / (color + vec3(1.0));
  outColor = vec4(pow(color, vec3(1.0 / 2.2)), 1.0);
}`;

  function compileShader(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(shader));
    }
    return shader;
  }

  function createProgram() {
    const program = gl.createProgram();
    gl.attachShader(program, compileShader(gl.VERTEX_SHADER, vertexSource));
    gl.attachShader(program, compileShader(gl.FRAGMENT_SHADER, fragmentSource));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program));
    }
    return program;
  }

  function perspective(fov, aspect, near, far) {
    const f = 1 / Math.tan(fov / 2);
    const nf = 1 / (near - far);
    return new Float32Array([
      f / aspect, 0, 0, 0,
      0, f, 0, 0,
      0, 0, (far + near) * nf, -1,
      0, 0, 2 * far * near * nf, 0,
    ]);
  }

  function subtract(a, b) {
    return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  }

  function dot(a, b) {
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  }

  function cross(a, b) {
    return [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0],
    ];
  }

  function normalize(vector) {
    const length = Math.hypot(vector[0], vector[1], vector[2]) || 1;
    return [vector[0] / length, vector[1] / length, vector[2] / length];
  }

  function lookAt(eye, target, up) {
    const z = normalize(subtract(eye, target));
    const x = normalize(cross(up, z));
    const y = cross(z, x);
    return new Float32Array([
      x[0], y[0], z[0], 0,
      x[1], y[1], z[1], 0,
      x[2], y[2], z[2], 0,
      -dot(x, eye), -dot(y, eye), -dot(z, eye), 1,
    ]);
  }

  function normalMatrix(model) {
    return new Float32Array([
      model[0], model[1], model[2],
      model[4], model[5], model[6],
      model[8], model[9], model[10],
    ]);
  }

  function translationScale(x, y, z, sx, sy, sz) {
    return new Float32Array([
      sx, 0, 0, 0,
      0, sy, 0, 0,
      0, 0, sz, 0,
      x, y, z, 1,
    ]);
  }

  function carTransform(x, z, angle) {
    const cosine = Math.cos(angle);
    const sine = Math.sin(angle);
    return new Float32Array([
      cosine, 0, -sine, 0,
      0, 1, 0, 0,
      sine, 0, cosine, 0,
      x, 0, z, 1,
    ]);
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function createGpuMesh(object) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);

    const positionBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, object.positions, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

    let normals = object.normals;
    if (!normals) {
      normals = new Float32Array(object.positions.length);
      for (let index = 1; index < normals.length; index += 3) normals[index] = 1;
    }
    const normalBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, normalBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, normals, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);

    let indices = object.indices;
    if (!indices) {
      indices = new Uint32Array(object.indexCount);
      for (let index = 0; index < indices.length; index += 1) indices[index] = index;
    }
    const indexBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);

    object.indexType =
      indices instanceof Uint32Array
        ? gl.UNSIGNED_INT
        : indices instanceof Uint16Array
          ? gl.UNSIGNED_SHORT
          : gl.UNSIGNED_BYTE;
    object.vao = vao;
    gl.bindVertexArray(null);
  }

  function createGround() {
    const vertices = new Float32Array([
      -2000, -1.3, -2000, 0, 1, 0,
      2000, -1.3, -2000, 0, 1, 0,
      -2000, -1.3, 2000, 0, 1, 0,
      2000, -1.3, -2000, 0, 1, 0,
      2000, -1.3, 2000, 0, 1, 0,
      -2000, -1.3, 2000, 0, 1, 0,
    ]);
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    gl.bindVertexArray(null);
    return vao;
  }

  function createBox() {
    const faces = [
      { normal: [1, 0, 0], vertices: [[0.5, -0.5, -0.5], [0.5, 0.5, -0.5], [0.5, 0.5, 0.5], [0.5, -0.5, 0.5]] },
      { normal: [-1, 0, 0], vertices: [[-0.5, -0.5, 0.5], [-0.5, 0.5, 0.5], [-0.5, 0.5, -0.5], [-0.5, -0.5, -0.5]] },
      { normal: [0, 1, 0], vertices: [[-0.5, 0.5, -0.5], [-0.5, 0.5, 0.5], [0.5, 0.5, 0.5], [0.5, 0.5, -0.5]] },
      { normal: [0, -1, 0], vertices: [[-0.5, -0.5, 0.5], [-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [0.5, -0.5, 0.5]] },
      { normal: [0, 0, 1], vertices: [[-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5]] },
      { normal: [0, 0, -1], vertices: [[0.5, -0.5, -0.5], [-0.5, -0.5, -0.5], [-0.5, 0.5, -0.5], [0.5, 0.5, -0.5]] },
    ];
    const positions = [];
    const normals = [];
    const indices = [];
    faces.forEach((face, faceIndex) => {
      for (const vertex of face.vertices) {
        positions.push(...vertex);
        normals.push(...face.normal);
      }
      const offset = faceIndex * 4;
      indices.push(offset, offset + 1, offset + 2, offset, offset + 2, offset + 3);
    });

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const positionBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(positions), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    const normalBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, normalBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(normals), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
    const indexBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, indexCount: indices.length, indexType: gl.UNSIGNED_SHORT };
  }

  function carLabel(car) {
    const match = /^car_(\d+)_([a-z]+)_([a-z]+)$/.exec(car.name);
    if (!match) return car.name;
    const type = match[2][0].toUpperCase() + match[2].slice(1);
    const colour = match[3][0].toUpperCase() + match[3].slice(1);
    return `#${match[1]} ${type} · ${colour}`;
  }

  function setStatus(message) {
    statusElement.textContent = message;
  }

  function buildCarSelect() {
    playerCarSelect.replaceChildren();
    for (const car of cars) {
      const option = document.createElement('option');
      option.value = String(car.index);
      option.textContent = carLabel(car);
      playerCarSelect.append(option);
    }
    playerCarSelect.value = '0';
  }

  function buildMapSelect() {
    mapSelect.replaceChildren();
    for (const map of maps) {
      const option = document.createElement('option');
      option.value = String(map.index);
      option.textContent = map.name;
      mapSelect.append(option);
    }
  }

  async function loadCars(arrayBuffer) {
    setStatus('Parsing cars…');
    await new Promise((resolve) => setTimeout(resolve, 0));
    const { json, bin } = parseGlb(arrayBuffer);
    const scene = flattenScene(json, bin);
    cars = scene.cars;
    for (const car of cars) {
      car.baseMatrix = Float32Array.from(car.drawObjects[0].matrix);
      car.baseMatrix[12] = 0;
      car.baseMatrix[13] = 0;
      car.baseMatrix[14] = 0;
      for (const object of car.drawObjects) createGpuMesh(object);
    }
    buildCarSelect();
    carsLoaded = true;
    maybeStart();
  }

  async function loadMaps(arrayBuffer) {
    setStatus('Parsing maps…');
    await new Promise((resolve) => setTimeout(resolve, 0));
    const { json, bin } = parseGlb(arrayBuffer);
    const scene = flattenScene(json, bin);
    mapObjects = scene.drawObjects;
    for (const object of mapObjects) {
      object.matrix = mat4Multiply(zUpToYUp, object.matrix);
      createGpuMesh(object);
    }
    maps = [];
    for (let row = 0; row < mapRows; row += 1) {
      for (let column = 0; column < mapColumns; column += 1) {
        maps.push({
          index: maps.length,
          name: `City ${maps.length + 1}`,
          center: [column * mapSpacing, 0, -row * mapSpacing],
        });
      }
    }
    buildMapSelect();
    mapsLoaded = true;
    maybeStart();
  }

  function maybeStart() {
    if (!carsLoaded || !mapsLoaded) return;
    loadMap(0);
    setStatus('Ready · WASD/arrows to drive · Space to brake · E to interact');
  }

  function createQuests(map) {
    const [x, , z] = map.center;
    return [
      { id: 'delivery', title: 'Delivery', type: 'delivery', position: [x + 60, 0, z + 40], color: [0.2, 1, 0.4], completed: false },
      { id: 'robbery', title: 'Stop the robbery', type: 'robbery', position: [x - 60, 0, z - 40], color: [1, 0.2, 0.2], completed: false },
      { id: 'sightseeing', title: 'Sightseeing tour', type: 'sightseeing', position: [x, 0, z + 70], color: [0.2, 0.6, 1], completed: false },
    ];
  }

  function activeQuest() {
    return quests.find((quest) => !quest.completed);
  }

  function questDistanceTo(quest) {
    return Math.hypot(player.x - quest.position[0], player.z - quest.position[2]);
  }

  function updateQuestList() {
    questList.replaceChildren();
    const active = activeQuest();
    for (const quest of quests) {
      const item = document.createElement('div');
      item.className = `quest-item${quest.completed ? ' completed' : ''}${active === quest ? ' active' : ''}`;
      item.textContent = quest.title;
      questList.append(item);
    }
  }

  function completeQuest(quest, points) {
    quest.completed = true;
    score += points;
    updateQuestList();
    setStatus(`${quest.title} completed!`);
  }

  function interact() {
    const quest = activeQuest();
    if (quest && quest.type === 'robbery' && questDistanceTo(quest) < 12) {
      completeQuest(quest, 500);
    }
  }

  function updateQuests() {
    const quest = activeQuest();
    if (!quest) {
      questName.textContent = 'All quests complete';
      questDistance.textContent = 'Choose another map';
      return;
    }
    questName.textContent = quest.title;
    const distance = questDistanceTo(quest);
    questDistance.textContent = `${Math.round(distance)} m`;
    if (quest.type === 'robbery') {
      if (distance < 12) questDistance.textContent += ' · Press E to stop the robbery';
    } else if (distance < 10) {
      completeQuest(quest, 100);
    }
  }

  function resetAi() {
    aiCars.length = 0;
    if (!cars.length || !maps.length) return;
    const map = maps[currentMap];
    const [centerX, , centerZ] = map.center;
    for (let index = 0; index < 20; index += 1) {
      const carIndex = (playerCarIndex + 1 + index) % cars.length;
      const vertical = index % 2 === 0;
      const lane = ((index % 5) - 2) * 30;
      let x;
      let z;
      let angle;
      if (vertical) {
        x = centerX + lane;
        z = centerZ + ((index * 37) % 240) - 120;
        angle = index % 4 < 2 ? Math.PI / 2 : -Math.PI / 2;
      } else {
        z = centerZ + lane;
        x = centerX + ((index * 53) % 240) - 120;
        angle = index % 4 < 2 ? 0 : Math.PI;
      }
      aiCars.push({ carIndex, x, z, angle, speed: 15 + (index % 7) * 3 });
    }
  }

  function loadMap(index) {
    currentMap = index;
    const map = maps[index];
    player.x = map.center[0];
    player.z = map.center[2];
    player.angle = 0;
    player.speed = 0;
    quests = createQuests(map);
    mapName.textContent = map.name;
    mapSelect.value = String(index);
    resetAi();
    updateQuestList();
  }

  function updatePlayer(dt) {
    if (input.forward) {
      player.speed += 300 * dt;
    } else if (input.backward) {
      player.speed -= 240 * dt;
    } else {
      player.speed *= Math.exp(-1.5 * dt);
    }
    if (input.brake) player.speed *= Math.exp(-6 * dt);

    const steering = (input.left ? -1 : 0) + (input.right ? 1 : 0);
    if (steering !== 0 && Math.abs(player.speed) > 0.5) {
      player.angle += steering * Math.sign(player.speed) * 1.8 * dt * Math.min(1, Math.abs(player.speed) / 30);
    }

    player.x += Math.cos(player.angle) * player.speed * dt;
    player.z += -Math.sin(player.angle) * player.speed * dt;

    const map = maps[currentMap];
    player.x = clamp(player.x, map.center[0] - mapHalfSize, map.center[0] + mapHalfSize);
    player.z = clamp(player.z, map.center[2] - mapHalfSize, map.center[2] + mapHalfSize);
  }

  function updateAi(dt) {
    const map = maps[currentMap];
    const minX = map.center[0] - mapHalfSize;
    const maxX = map.center[0] + mapHalfSize;
    const minZ = map.center[2] - mapHalfSize;
    const maxZ = map.center[2] + mapHalfSize;
    for (const ai of aiCars) {
      ai.x += Math.cos(ai.angle) * ai.speed * dt;
      ai.z += -Math.sin(ai.angle) * ai.speed * dt;
      if (ai.x < minX) ai.x = maxX;
      else if (ai.x > maxX) ai.x = minX;
      if (ai.z < minZ) ai.z = maxZ;
      else if (ai.z > maxZ) ai.z = minZ;
    }
  }

  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.floor(canvas.clientWidth * dpr);
    const height = Math.floor(canvas.clientHeight * dpr);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
  }

  function setModel(model) {
    gl.uniformMatrix4fv(uniforms.model, false, model);
    gl.uniformMatrix3fv(uniforms.normalMatrix, false, normalMatrix(model));
  }

  function setMaterial(object, highlight) {
    gl.uniform3fv(uniforms.baseColor, object.baseColor);
    gl.uniform1f(uniforms.metallic, object.metallic);
    gl.uniform1f(uniforms.roughness, object.roughness);
    gl.uniform1f(uniforms.highlight, highlight);
    gl.uniform1f(uniforms.grid, 0);
  }

  function drawCar(car, model, highlight) {
    const normals = normalMatrix(model);
    for (const object of car.drawObjects) {
      gl.bindVertexArray(object.vao);
      gl.uniformMatrix4fv(uniforms.model, false, model);
      gl.uniformMatrix3fv(uniforms.normalMatrix, false, normals);
      setMaterial(object, highlight);
      gl.drawElements(gl.TRIANGLES, object.indexCount, object.indexType, 0);
    }
  }

  function frame(now) {
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;
    if (cars.length && maps.length) {
      updatePlayer(dt);
      updateAi(dt);
      updateQuests();
      speedLabel.textContent = `${Math.round(Math.abs(player.speed) * 0.45)} km/h`;
      scoreLabel.textContent = `Score: ${score.toLocaleString()}`;
    }

    resizeCanvas();
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0.025, 0.03, 0.045, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);

    const forwardX = Math.cos(player.angle);
    const forwardZ = -Math.sin(player.angle);
    const eye = [player.x - forwardX * 12, 6 + Math.min(Math.abs(player.speed) * 0.02, 20), player.z - forwardZ * 12];
    const target = [player.x, 1, player.z];
    const view = lookAt(eye, target, [0, 1, 0]);
    const projection = perspective(Math.PI / 3, canvas.width / canvas.height, 0.1, cameraFar);
    const viewProjection = mat4Multiply(projection, view);

    gl.useProgram(program);
    gl.uniformMatrix4fv(uniforms.viewProjection, false, viewProjection);
    gl.uniform3fv(uniforms.cameraPosition, eye);

    gl.bindVertexArray(groundVao);
    setModel(identity);
    gl.uniform3fv(uniforms.baseColor, [0.05, 0.06, 0.08]);
    gl.uniform1f(uniforms.metallic, 0);
    gl.uniform1f(uniforms.roughness, 1);
    gl.uniform1f(uniforms.highlight, 0);
    gl.uniform1f(uniforms.grid, 1);
    gl.drawArrays(gl.TRIANGLES, 0, 6);

    for (const object of mapObjects) {
      gl.bindVertexArray(object.vao);
      setModel(object.matrix);
      setMaterial(object, 0);
      gl.drawElements(gl.TRIANGLES, object.indexCount, object.indexType, 0);
    }

    gl.bindVertexArray(boxVao.vao);
    for (const quest of quests) {
      if (quest.completed) continue;
      setModel(translationScale(quest.position[0], 2, quest.position[2], 2, 4, 2));
      gl.uniform3fv(uniforms.baseColor, quest.color);
      gl.uniform1f(uniforms.metallic, 0);
      gl.uniform1f(uniforms.roughness, 0.4);
      gl.uniform1f(uniforms.highlight, 1);
      gl.uniform1f(uniforms.grid, 0);
      gl.drawElements(gl.TRIANGLES, boxVao.indexCount, boxVao.indexType, 0);
    }

    for (const ai of aiCars) {
      const car = cars[ai.carIndex];
      const model = mat4Multiply(carTransform(ai.x, ai.z, ai.angle), car.baseMatrix);
      drawCar(car, model, 0);
    }

    if (cars.length) {
      const car = cars[playerCarIndex];
      const model = mat4Multiply(carTransform(player.x, player.z, player.angle), car.baseMatrix);
      drawCar(car, model, 0);
    }

    requestAnimationFrame(frame);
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
    if (event.code === 'KeyE') interact();
  });

  window.addEventListener('keyup', (event) => {
    const control = keyControls[event.code];
    if (control) {
      input[control] = false;
      event.preventDefault();
    }
  });

  window.addEventListener('blur', () => {
    for (const control of Object.keys(input)) input[control] = false;
  });

  mapSelect.addEventListener('change', () => loadMap(Number(mapSelect.value)));
  playerCarSelect.addEventListener('change', () => {
    playerCarIndex = Number(playerCarSelect.value);
    resetAi();
  });
  interactButton.addEventListener('click', interact);

  carsInput.addEventListener('change', async () => {
    const file = carsInput.files[0];
    if (!file) return;
    try {
      await loadCars(await file.arrayBuffer());
    } catch (error) {
      setStatus(`Failed to load ${file.name}: ${error.message}`);
      console.error(error);
    }
  });

  mapsInput.addEventListener('change', async () => {
    const file = mapsInput.files[0];
    if (!file) return;
    try {
      await loadMaps(await file.arrayBuffer());
    } catch (error) {
      setStatus(`Failed to load ${file.name}: ${error.message}`);
      console.error(error);
    }
  });

  async function loadFromUrl(url, type) {
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      if (type === 'cars') await loadCars(await response.arrayBuffer());
      else await loadMaps(await response.arrayBuffer());
    } catch (error) {
      setStatus(`Could not auto-load ${url}. Use the file pickers.`);
      console.error(error);
    }
  }

  try {
    program = createProgram();
    uniforms = {
      viewProjection: gl.getUniformLocation(program, 'uViewProjection'),
      model: gl.getUniformLocation(program, 'uModel'),
      normalMatrix: gl.getUniformLocation(program, 'uNormalMatrix'),
      baseColor: gl.getUniformLocation(program, 'uBaseColor'),
      cameraPosition: gl.getUniformLocation(program, 'uCameraPosition'),
      metallic: gl.getUniformLocation(program, 'uMetallic'),
      roughness: gl.getUniformLocation(program, 'uRoughness'),
      highlight: gl.getUniformLocation(program, 'uHighlight'),
      grid: gl.getUniformLocation(program, 'uGrid'),
    };
    groundVao = createGround();
    boxVao = createBox();
    requestAnimationFrame(frame);
    loadFromUrl('100_cars.glb', 'cars');
    loadFromUrl('15_large_city_maps_one_world.glb', 'maps');
  } catch (error) {
    setStatus(error.message);
    console.error(error);
  }
})();
