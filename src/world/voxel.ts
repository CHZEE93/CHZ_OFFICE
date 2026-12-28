import { layout } from "./layout";
import { animal } from "./animals";
import * as T from "three";
import { office, type Box } from "./office3d";
import { type Actor } from "./actors";
import { centers } from "../staff";

import { pet } from "./pets3d";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
export function createView(
  canvas: HTMLCanvasElement,
  actors: Actor[],
  tags: HTMLElement[],
  labels: HTMLElement[],
) {
  const renderer = new T.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
  });
  let width = 0,
    height = 0;
  renderer.setPixelRatio(Math.min(1.5, Math.max(1.2, window.devicePixelRatio)));
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-600, 600, 381, -381, 1, 4000);
  const geometry = new T.BoxGeometry(),
    material = new T.MeshLambertMaterial();
  const matrix = new T.Matrix4(),
    color = new T.Color();
  function batch(count: number, shape: T.BufferGeometry = geometry) {
    const mesh = new T.InstancedMesh(shape, material, count);
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    mesh.count = 0;
    scene.add(mesh);
    const add: Box = (x, z, y, w, d, h, c) => {
      const i = mesh.count++;
      mesh.setMatrixAt(
        i,
        matrix.makeScale(w, h, d).setPosition(x, y + h / 2, z),
      );
      mesh.setColorAt(i, color.set(c));
    };
    return { mesh, add };
  }
  const room = batch(4096),
    soft = batch(1200, new RoundedBoxGeometry(1, 1, 1, 2, 0.19)),
    foliage = batch(480, new T.SphereGeometry(0.5, 12, 9)),
    tailoring = batch(640, new RoundedBoxGeometry(2, 2, 2, 1, 0.48)),
    people = batch(950, new T.SphereGeometry(1, 20, 14));
  function rebuild() {
    const batches = [room, soft, foliage];
    for (const b of batches) b.mesh.count = 0;
    office(room.add, soft.add, foliage.add);
    for (const b of batches) {
      b.mesh.instanceMatrix.needsUpdate = true;
      b.mesh.instanceColor!.needsUpdate = true;
    }
    renderer.shadowMap.needsUpdate = true;
  }
  rebuild();
  soft.mesh.castShadow = true;
  foliage.mesh.castShadow = true;
  room.mesh.castShadow = true;
  scene.add(new T.HemisphereLight(0xfff8f1, 0xffdeef, 1.82));
  const sun = new T.DirectionalLight(0xfff8f1, 1.95);
  sun.position.set(100, 900, 680);
  sun.target.position.set(504, 0, 350);
  scene.add(sun, sun.target);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, {
    left: -650,
    right: 650,
    top: 570,
    bottom: -570,
    near: 1,
    far: 2100,
  });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.normalBias = 1;
  sun.shadow.bias = -0.0003;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  const ray = new T.Raycaster(),
    plane = new T.Plane(new T.Vector3(0, 1, 0), 0);
  const initialYaw = 8;
  let yaw = initialYaw,
    zoom = 1;
  const me = actors[actors.length - 1];
  const marker = new T.Vector3();
  function pin(el: HTMLElement, x: number, z: number, height: number) {
    marker.set(x, height, z).project(camera);
    el.style.left = 50 + marker.x * 50 + "%";
    el.style.top = 50 - marker.y * 50 + "%";
  }
  function draw(time: number) {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    const aspect = w / h;
    if (w !== width || h !== height) {
      width = w;
      height = h;
      renderer.setSize(w, h, false);
      camera.top = 600 / aspect;
      camera.bottom = -camera.top;
    }
    const angle = (yaw * Math.PI) / 180,
      pitch = T.MathUtils.clamp(1.53 - aspect * 0.45, 0.57, 0.94);
    const size = Math.max(
      1004 * Math.cos(angle) + 566 * Math.abs(Math.sin(angle)) + 16,
      (Math.sin(pitch) *
        (566 * Math.cos(angle) + 1004 * Math.abs(Math.sin(angle))) +
        Math.cos(pitch) * 146 +
        22) *
        aspect,
    );
    camera.zoom = (1200 * zoom) / size;
    camera.updateProjectionMatrix();
    const target = new T.Vector3(504, 43, 350);
    if (zoom > 1) target.lerp(new T.Vector3(me.x, 30, me.y), 1 - 1 / zoom ** 2);
    camera.position
      .set(
        Math.sin(angle) * Math.cos(pitch),
        Math.sin(pitch),
        Math.cos(angle) * Math.cos(pitch),
      )
      .multiplyScalar(1700)
      .add(target);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    tailoring.mesh.count = people.mesh.count = 0;
    actors.forEach((a, i) => {
      if (!a.placed) return;
      pet(people.mesh, tailoring.mesh, a, time, angle);
      pin(
        tags[i],
        a.x,
        a.y,
        (animal(a.id).kind === "rabbit" ? 86 : 76) +
          (a.pose === "work" ? 38 : 0),
      );
    });
    centers.forEach((x, i) => pin(labels[i], x, 86, 119));
    pin(labels[3], 180, 465 - layout.depth, 17);
    pin(labels[4], 676, 465, 74);
    people.mesh.instanceMatrix.needsUpdate = true;
    people.mesh.instanceColor!.needsUpdate = true;
    tailoring.mesh.instanceMatrix.needsUpdate = true;
    tailoring.mesh.instanceColor!.needsUpdate = true;
    renderer.render(scene, camera);
  }
  return {
    draw,
    rebuild,
    rotate(delta: number) {
      yaw = Math.max(-38, Math.min(38, yaw + delta));
    },
    magnify(scale: number) {
      zoom = Math.max(1, Math.min(2.5, zoom * scale));
    },
    reset() {
      zoom = 1;
      yaw = initialYaw;
    },
    pick(x: number, y: number) {
      ray.setFromCamera(new T.Vector2(x * 2 - 1, 1 - y * 2), camera);
      const hit = new T.Vector3();
      for (const a of actors
        .slice(0, -1)
        .filter((a) => a.placed)
        .sort(
          (a, b) =>
            camera.position.distanceToSquared(new T.Vector3(a.x, 25, a.y)) -
            camera.position.distanceToSquared(new T.Vector3(b.x, 25, b.y)),
        )) {
        if (
          ray.ray.intersectBox(
            new T.Box3(
              new T.Vector3(a.x - 21, 0, a.y - 17),
              new T.Vector3(a.x + 21, 65, a.y + 17),
            ),
            hit,
          )
        )
          return { actor: a };
      }
      ray.ray.intersectPlane(plane, hit);
      return { x: hit.x, y: hit.z };
    },
  };
}
