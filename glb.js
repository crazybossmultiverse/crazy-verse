(function (global) {
  const COMPONENT_ARRAYS = {
    5120: Int8Array,
    5121: Uint8Array,
    5122: Int16Array,
    5123: Uint16Array,
    5125: Uint32Array,
    5126: Float32Array,
  };

  const TYPE_COMPONENTS = {
    SCALAR: 1,
    VEC2: 2,
    VEC3: 3,
    VEC4: 4,
    MAT2: 4,
    MAT3: 9,
    MAT4: 16,
  };

  function toArrayBuffer(input) {
    if (input instanceof ArrayBuffer) return input;
    if (ArrayBuffer.isView(input)) {
      return input.buffer.slice(input.byteOffset, input.byteOffset + input.byteLength);
    }
    throw new TypeError('Expected an ArrayBuffer or typed array');
  }

  function parseGlb(input) {
    const arrayBuffer = toArrayBuffer(input);
    const view = new DataView(arrayBuffer);
    if (view.getUint32(0, true) !== 0x46546c67) {
      throw new Error('Invalid GLB magic');
    }
    const version = view.getUint32(4, true);
    if (version !== 2) throw new Error(`Unsupported GLB version ${version}`);
    const length = view.getUint32(8, true);
    let offset = 12;
    let json = null;
    let bin = null;

    while (offset < length) {
      const chunkLength = view.getUint32(offset, true);
      const chunkType = view.getUint32(offset + 4, true);
      offset += 8;
      const chunk = arrayBuffer.slice(offset, offset + chunkLength);
      offset += chunkLength;
      if (chunkType === 0x4e4f534a) {
        json = JSON.parse(new TextDecoder().decode(chunk));
      } else if (chunkType === 0x004e4942) {
        bin = chunk;
      }
    }

    if (!json || !bin) throw new Error('GLB must contain JSON and BIN chunks');
    return { json, bin };
  }

  function readComponent(view, offset, componentType) {
    switch (componentType) {
      case 5120:
        return view.getInt8(offset);
      case 5121:
        return view.getUint8(offset);
      case 5122:
        return view.getInt16(offset, true);
      case 5123:
        return view.getUint16(offset, true);
      case 5125:
        return view.getUint32(offset, true);
      case 5126:
        return view.getFloat32(offset, true);
      default:
        throw new Error(`Unsupported component type ${componentType}`);
    }
  }

  function readAccessor(json, bin, index) {
    const accessor = json.accessors[index];
    const view = json.bufferViews[accessor.bufferView];
    const ArrayType = COMPONENT_ARRAYS[accessor.componentType];
    const components = TYPE_COMPONENTS[accessor.type];
    if (!ArrayType || !components) throw new Error(`Unsupported accessor ${index}`);

    const elementBytes = components * ArrayType.BYTES_PER_ELEMENT;
    const start = (view.byteOffset || 0) + (accessor.byteOffset || 0);
    const stride = view.byteStride || elementBytes;
    const count = accessor.count * components;

    if (
      !view.byteStride &&
      start % ArrayType.BYTES_PER_ELEMENT === 0 &&
      start + accessor.count * elementBytes <= bin.byteLength
    ) {
      return new ArrayType(bin, start, count);
    }

    const result = new ArrayType(count);
    const dataView = new DataView(bin);
    for (let element = 0; element < accessor.count; element += 1) {
      for (let component = 0; component < components; component += 1) {
        const offset = start + element * stride + component * ArrayType.BYTES_PER_ELEMENT;
        result[element * components + component] = readComponent(
          dataView,
          offset,
          accessor.componentType,
        );
      }
    }
    return result;
  }

  function mat4Identity() {
    return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  }

  function mat4Multiply(a, b) {
    const out = new Float32Array(16);
    for (let column = 0; column < 4; column += 1) {
      for (let row = 0; row < 4; row += 1) {
        out[column * 4 + row] =
          a[row] * b[column * 4] +
          a[4 + row] * b[column * 4 + 1] +
          a[8 + row] * b[column * 4 + 2] +
          a[12 + row] * b[column * 4 + 3];
      }
    }
    return out;
  }

  function nodeMatrix(node) {
    if (node.matrix) return Float32Array.from(node.matrix);
    const translation = node.translation || [0, 0, 0];
    const rotation = node.rotation || [0, 0, 0, 1];
    const scale = node.scale || [1, 1, 1];
    const [x, y, z, w] = rotation;
    const [sx, sy, sz] = scale;
    const x2 = x + x;
    const y2 = y + y;
    const z2 = z + z;
    const xx = x * x2;
    const xy = x * y2;
    const xz = x * z2;
    const yy = y * y2;
    const yz = y * z2;
    const zz = z * z2;
    const wx = w * x2;
    const wy = w * y2;
    const wz = w * z2;
    return new Float32Array([
      (1 - (yy + zz)) * sx,
      (xy + wz) * sx,
      (xz - wy) * sx,
      0,
      (xy - wz) * sy,
      (1 - (xx + zz)) * sy,
      (yz + wx) * sy,
      0,
      (xz + wy) * sz,
      (yz - wx) * sz,
      (1 - (xx + yy)) * sz,
      0,
      translation[0],
      translation[1],
      translation[2],
      1,
    ]);
  }

  function flattenScene(json, bin) {
    const cars = [];
    const drawObjects = [];
    const scene = json.scenes[json.scene ?? 0];

    function visit(nodeIndex, parentMatrix, currentCar) {
      const node = json.nodes[nodeIndex];
      const world = mat4Multiply(parentMatrix, nodeMatrix(node));
      let car = currentCar;

      if (node.children && /^car_\d+_.+/.test(node.name || '')) {
        car = {
          index: cars.length,
          name: node.name,
          position: [world[12], world[13], world[14]],
          drawObjects: [],
          triangles: 0,
        };
        cars.push(car);
      }

      if (node.mesh !== undefined) {
        const mesh = json.meshes[node.mesh];
        for (const primitive of mesh.primitives) {
          if ((primitive.mode ?? 4) !== 4) continue;
          const material = json.materials[primitive.material] || {};
          const pbr = material.pbrMetallicRoughness || {};
          const positions = readAccessor(json, bin, primitive.attributes.POSITION);
          const normals =
            primitive.attributes.NORMAL !== undefined
              ? readAccessor(json, bin, primitive.attributes.NORMAL)
              : null;
          const indices =
            primitive.indices !== undefined ? readAccessor(json, bin, primitive.indices) : null;
          const indexCount = indices ? indices.length : positions.length / 3;
          const drawObject = {
            carIndex: car ? car.index : -1,
            name: mesh.name || node.name || 'mesh',
            materialName: material.name || '',
            baseColor: (pbr.baseColorFactor || [0.8, 0.8, 0.8, 1]).slice(0, 3),
            metallic: pbr.metallicFactor ?? 0.5,
            roughness: pbr.roughnessFactor ?? 0.5,
            positions,
            normals,
            indices,
            indexCount,
            matrix: world,
          };
          if (car) car.drawObjects.push(drawObject);
          drawObjects.push(drawObject);
        }
      }

      if (node.children) {
        for (const child of node.children) visit(child, world, car);
      }
    }

    for (const root of scene.nodes) visit(root, mat4Identity(), null);

    for (const car of cars) {
      car.triangles = car.drawObjects.reduce((sum, object) => sum + object.indexCount / 3, 0);
    }

    const totalTriangles = drawObjects.reduce((sum, object) => sum + object.indexCount / 3, 0);
    return { cars, drawObjects, totalTriangles };
  }

  const api = {
    parseGlb,
    flattenScene,
    readAccessor,
    mat4Identity,
    mat4Multiply,
    nodeMatrix,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.GlbUtils = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
