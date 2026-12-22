(() => {
  const canvas = document.querySelector('#glcanvas');
  const statusElement = document.querySelector('#status');
  const fileInput = document.querySelector('#file-input');
  const searchInput = document.querySelector('#search');
  const carList = document.querySelector('#car-list');
  const selectedName = document.querySelector('#selected-name');
  const selectedDetails = document.querySelector('#selected-details');
  const overviewButton = document.querySelector('#overview');
  const previousButton = document.querySelector('#prev');
  const nextButton = document.querySelector('#next');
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
  const camera = { target: [31.5, 0.8, 18], yaw: 0.7, pitch: 0.75, distance: 100 };
  let cars = [];
  let drawObjects = [];
  let selectedIndex = -1;
  let program;
  let uniforms;
  let groundVao;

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

  function cameraPosition() {
    const horizontal = Math.cos(camera.pitch) * camera.distance;
    return [
      camera.target[0] + horizontal * Math.sin(camera.yaw),
      camera.target[1] + Math.sin(camera.pitch) * camera.distance,
      camera.target[2] + horizontal * Math.cos(camera.yaw),
    ];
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
    object.normalMatrix = normalMatrix(object.matrix);
    object.vao = vao;
    gl.bindVertexArray(null);
  }

  function createGround() {
    const vertices = new Float32Array([
      -20, 0, -20, 0, 1, 0,
      90, 0, -20, 0, 1, 0,
      -20, 0, 60, 0, 1, 0,
      90, 0, -20, 0, 1, 0,
      90, 0, 60, 0, 1, 0,
      -20, 0, 60, 0, 1, 0,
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

  function carLabel(car) {
    const match = /^car_(\d+)_([a-z]+)_([a-z]+)$/.exec(car.name);
    if (!match) return car.name;
    const type = match[2][0].toUpperCase() + match[2].slice(1);
    const colour = match[3][0].toUpperCase() + match[3].slice(1);
    return `#${match[1]} ${type} · ${colour}`;
  }

  function updateListSelection() {
    for (const item of carList.children) {
      item.classList.toggle('selected', Number(item.dataset.index) === selectedIndex);
    }
  }

  function buildCarList() {
    carList.replaceChildren();
    for (const car of cars) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'car-item';
      button.dataset.index = String(car.index);
      const label = document.createElement('span');
      label.textContent = carLabel(car);
      const meta = document.createElement('small');
      meta.textContent = `${car.triangles.toLocaleString()} tris`;
      button.append(label, meta);
      button.addEventListener('click', () => selectCar(car.index));
      carList.append(button);
    }
  }

  function selectCar(index) {
    if (index < 0 || index >= cars.length) return;
    selectedIndex = index;
    const car = cars[index];
    selectedName.textContent = carLabel(car);
    selectedDetails.textContent = `${car.name} · ${car.triangles.toLocaleString()} triangles`;
    camera.target = [car.position[0], 0.8, car.position[2]];
    camera.distance = 8;
    updateListSelection();
  }

  function overview() {
    if (!cars.length) return;
    const xs = cars.map((car) => car.position[0]);
    const zs = cars.map((car) => car.position[2]);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minZ = Math.min(...zs);
    const maxZ = Math.max(...zs);
    camera.target = [(minX + maxX) / 2, 0.8, (minZ + maxZ) / 2];
    camera.distance = Math.max(maxX - minX, maxZ - minZ) * 1.25 + 20;
    camera.yaw = 0.7;
    camera.pitch = 0.85;
    selectedName.textContent = 'Showroom overview';
    selectedDetails.textContent = `${cars.length} cars · drag to orbit · scroll to zoom`;
  }

  async function loadGlb(arrayBuffer) {
    setStatus('Parsing GLB…');
    await new Promise((resolve) => setTimeout(resolve, 0));
    const { json, bin } = parseGlb(arrayBuffer);
    const scene = flattenScene(json, bin);
    cars = scene.cars;
    drawObjects = scene.drawObjects;
    for (const object of drawObjects) createGpuMesh(object);
    buildCarList();
    setStatus(`${cars.length} cars loaded · drag to orbit · scroll to zoom`);
    if (cars.length) selectCar(0);
  }

  function setStatus(message) {
    statusElement.textContent = message;
  }

  async function loadFromUrl(url) {
    try {
      setStatus('Loading 100_cars.glb…');
      const response = await fetch(url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      await loadGlb(await response.arrayBuffer());
    } catch (error) {
      setStatus('Auto-load failed. Choose 100_cars.glb using the file picker.');
      console.error(error);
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

  function frame() {
    resizeCanvas();
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0.025, 0.03, 0.045, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);

    const eye = cameraPosition();
    const view = lookAt(eye, camera.target, [0, 1, 0]);
    const projection = perspective(Math.PI / 3, canvas.width / canvas.height, 0.1, 500);
    const viewProjection = mat4Multiply(projection, view);

    gl.useProgram(program);
    gl.uniformMatrix4fv(uniforms.viewProjection, false, viewProjection);
    gl.uniform3fv(uniforms.cameraPosition, eye);

    gl.bindVertexArray(groundVao);
    gl.uniformMatrix4fv(uniforms.model, false, identity);
    gl.uniformMatrix3fv(uniforms.normalMatrix, false, normalMatrix(identity));
    gl.uniform3fv(uniforms.baseColor, [0.05, 0.06, 0.08]);
    gl.uniform1f(uniforms.metallic, 0);
    gl.uniform1f(uniforms.roughness, 1);
    gl.uniform1f(uniforms.highlight, 0);
    gl.uniform1f(uniforms.grid, 1);
    gl.drawArrays(gl.TRIANGLES, 0, 6);

    gl.uniform1f(uniforms.grid, 0);
    for (const object of drawObjects) {
      gl.bindVertexArray(object.vao);
      gl.uniformMatrix4fv(uniforms.model, false, object.matrix);
      gl.uniformMatrix3fv(uniforms.normalMatrix, false, object.normalMatrix);
      gl.uniform3fv(uniforms.baseColor, object.baseColor);
      gl.uniform1f(uniforms.metallic, object.metallic);
      gl.uniform1f(uniforms.roughness, object.roughness);
      gl.uniform1f(uniforms.highlight, object.carIndex === selectedIndex ? 1 : 0);
      gl.drawElements(gl.TRIANGLES, object.indexCount, object.indexType, 0);
    }

    requestAnimationFrame(frame);
  }

  let dragging = false;
  let lastX = 0;
  let lastY = 0;

  canvas.addEventListener('pointerdown', (event) => {
    dragging = true;
    lastX = event.clientX;
    lastY = event.clientY;
    canvas.setPointerCapture(event.pointerId);
  });

  canvas.addEventListener('pointermove', (event) => {
    if (!dragging) return;
    const deltaX = event.clientX - lastX;
    const deltaY = event.clientY - lastY;
    lastX = event.clientX;
    lastY = event.clientY;
    camera.yaw -= deltaX * 0.005;
    camera.pitch = Math.max(0.05, Math.min(1.45, camera.pitch + deltaY * 0.005));
  });

  canvas.addEventListener('pointerup', () => {
    dragging = false;
  });
  canvas.addEventListener('pointercancel', () => {
    dragging = false;
  });
  canvas.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault();
      camera.distance = Math.max(3, Math.min(250, camera.distance * Math.exp(event.deltaY * 0.001)));
    },
    { passive: false },
  );

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files[0];
    if (!file) return;
    try {
      setStatus(`Loading ${file.name}…`);
      await loadGlb(await file.arrayBuffer());
    } catch (error) {
      setStatus(`Failed to load ${file.name}: ${error.message}`);
      console.error(error);
    }
  });

  searchInput.addEventListener('input', () => {
    const query = searchInput.value.trim().toLowerCase();
    for (const item of carList.children) {
      item.style.display = !query || item.textContent.toLowerCase().includes(query) ? 'flex' : 'none';
    }
  });

  overviewButton.addEventListener('click', overview);
  previousButton.addEventListener('click', () => {
    if (!cars.length) return;
    const current = selectedIndex < 0 ? 0 : selectedIndex;
    selectCar((current - 1 + cars.length) % cars.length);
  });
  nextButton.addEventListener('click', () => {
    if (!cars.length) return;
    const current = selectedIndex < 0 ? 0 : selectedIndex;
    selectCar((current + 1) % cars.length);
  });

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
    requestAnimationFrame(frame);
    loadFromUrl('100_cars.glb');
  } catch (error) {
    setStatus(error.message);
    console.error(error);
  }
})();
