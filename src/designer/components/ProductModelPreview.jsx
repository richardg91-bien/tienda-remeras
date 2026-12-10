import { Center, useGLTF, useTexture } from "@react-three/drei";
import {
  CircleGeometry,
  BufferAttribute,
  DoubleSide,
  ExtrudeGeometry,
  LatheGeometry,
  PlaneGeometry,
  Shape,
  ShapeGeometry,
  Vector2,
} from "three";
import { useMemo } from "react";
import { getPlateShape } from "../utils/productModelPreviewUtils.js";

const FALLBACK_TEXTURE = "/3Dmodels/textures/design-fallback.png";

function createRoundedRectShape(width, height, radius) {
  const shape = new Shape();
  const halfWidth = width / 2;
  const halfHeight = height / 2;
  shape.moveTo(-halfWidth + radius, -halfHeight);
  shape.lineTo(halfWidth - radius, -halfHeight);
  shape.quadraticCurveTo(halfWidth, -halfHeight, halfWidth, -halfHeight + radius);
  shape.lineTo(halfWidth, halfHeight - radius);
  shape.quadraticCurveTo(halfWidth, halfHeight, halfWidth - radius, halfHeight);
  shape.lineTo(-halfWidth + radius, halfHeight);
  shape.quadraticCurveTo(-halfWidth, halfHeight, -halfWidth, halfHeight - radius);
  shape.lineTo(-halfWidth, -halfHeight + radius);
  shape.quadraticCurveTo(-halfWidth, -halfHeight, -halfWidth + radius, -halfHeight);
  return shape;
}

function createSpecialPlateShape() {
  const shape = new Shape();
  shape.moveTo(-0.58, -0.36);
  shape.bezierCurveTo(-0.52, -0.56, -0.22, -0.62, 0.02, -0.55);
  shape.bezierCurveTo(0.28, -0.64, 0.58, -0.48, 0.61, -0.22);
  shape.bezierCurveTo(0.68, 0.02, 0.52, 0.31, 0.28, 0.45);
  shape.bezierCurveTo(0.05, 0.59, -0.28, 0.53, -0.48, 0.38);
  shape.bezierCurveTo(-0.69, 0.22, -0.69, -0.12, -0.58, -0.36);
  shape.closePath();
  return shape;
}

function createPlateGeometry(shape) {
  if (shape === "circle") {
    const profile = [
      new Vector2(0, -0.065),
      new Vector2(0.58, -0.065),
      new Vector2(0.63, -0.045),
      new Vector2(0.65, -0.015),
      new Vector2(0.64, 0.025),
      new Vector2(0.59, 0.065),
      new Vector2(0.50, 0.095),
      new Vector2(0.34, 0.112),
      new Vector2(0.12, 0.118),
      new Vector2(0, 0.118),
    ];
    const geometry = new LatheGeometry(profile, 128);
    geometry.computeVertexNormals();
    return geometry;
  }

  const width = shape === "rectangle" ? 1.55 : 1.25;
  const height = shape === "rectangle" ? 1.05 : 1.25;
  const baseShape = shape === "special"
    ? createSpecialPlateShape()
    : createRoundedRectShape(width, height, shape === "square" ? 0.11 : 0.08);
  const geometry = new ExtrudeGeometry(baseShape, {
    depth: 0.12,
    steps: 1,
    bevelEnabled: true,
    bevelSegments: 5,
    bevelSize: 0.018,
    bevelThickness: 0.018,
    curveSegments: 48,
  });
  geometry.translate(0, 0, -0.06);
  geometry.computeVertexNormals();
  return geometry;
}

function createPrintableSurfaceGeometry(shape) {
  if (shape === "circle") return new CircleGeometry(0.54, 128);
  if (shape === "special") return new ShapeGeometry(createSpecialPlateShape(), 64);
  const width = shape === "rectangle" ? 1.47 : 1.17;
  const height = shape === "rectangle" ? 0.97 : 1.17;
  return new PlaneGeometry(width, height);
}

function createCapPrintSurfaceGeometry() {
  const geometry = new PlaneGeometry(0.44, 0.32, 24, 16);
  const positions = geometry.attributes.position;
  const adjusted = new Float32Array(positions.count * 3);
  for (let index = 0; index < positions.count; index += 1) {
    const localX = positions.getX(index);
    const localY = positions.getY(index);
    const normalizedX = localX / 0.22;
    const normalizedY = localY / 0.16;
    adjusted[index * 3] = localX;
    adjusted[index * 3 + 1] = localY;
    adjusted[index * 3 + 2] = 0.91 - 0.08 * normalizedX * normalizedX - 0.05 * normalizedY * normalizedY;
  }
  geometry.setAttribute("position", new BufferAttribute(adjusted, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function PlateSurface({ shape, texture }) {
  const isCircle = shape === "circle";
  const geometry = useMemo(() => createPlateGeometry(shape), [shape]);
  const printableGeometry = useMemo(() => createPrintableSurfaceGeometry(shape), [shape]);

  return (
    <group>
      <mesh
        geometry={geometry}
        rotation={isCircle ? [Math.PI / 2, 0, 0] : [0, 0, 0]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial color="#f3f1ea" roughness={0.72} />
      </mesh>
      <mesh
        geometry={printableGeometry}
        position={[0, 0, isCircle ? 0.122 : 0.085]}
      >
        <meshBasicMaterial map={texture} transparent toneMapped={false} />
      </mesh>
    </group>
  );
}

export function PlateProductModel({ model, designTexture }) {
  const texture = useTexture(designTexture || FALLBACK_TEXTURE);
  const shape = getPlateShape(model);

  return (
    <Center position={[0, -0.05, 0]}>
      <PlateSurface shape={shape} texture={texture} />
    </Center>
  );
}

export function CapProductModel({ designTexture }) {
  const { nodes, materials } = useGLTF("/3models/red-baseball-cap.glb");
  const texture = useTexture(designTexture || FALLBACK_TEXTURE);
  const printTexture = useMemo(() => {
    const clone = texture.clone();
    clone.flipY = false;
    clone.needsUpdate = true;
    return clone;
  }, [texture]);
  const printSurfaceGeometry = useMemo(() => createCapPrintSurfaceGeometry(), []);
  const sourceMaterial = materials["Material"];
  const material = useMemo(() => {
    if (!sourceMaterial) return undefined;
    const clone = sourceMaterial.clone();
    clone.color.set("#b91c1c");
    clone.roughness = 0.78;
    clone.metalness = 0.02;
    clone.toneMapped = false;
    clone.needsUpdate = true;
    return clone;
  }, [sourceMaterial]);

  return (
    <Center position={[0, -0.05, 0]}>
      <mesh geometry={nodes.Mesh.geometry} material={material} castShadow receiveShadow>
      </mesh>
      <mesh
        geometry={printSurfaceGeometry}
        position={[-0.24, -0.36, 0]}
        renderOrder={10}
      >
        <meshBasicMaterial
          map={printTexture}
          transparent
          toneMapped={false}
          depthTest={false}
          depthWrite={false}
          side={DoubleSide}
        />
      </mesh>
    </Center>
  );
}

useGLTF.preload("/3models/red-baseball-cap.glb");
