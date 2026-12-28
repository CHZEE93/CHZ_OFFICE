import * as T from "three";
import type { Actor } from "./actors";
import { animal, ink, blush, cream, citrus } from "./animals";

const pose = new T.Matrix4(),
  face = new T.Matrix4(),
  part = new T.Matrix4(),
  tint = new T.Color();
export function pet(
  mesh: T.InstancedMesh,
  tailoring: T.InstancedMesh,
  a: Actor,
  time: number,
  yaw: number,
) {
  const { kind, fur, shirt, accent, glasses, tie, lead } = animal(a.id);
  const presenting = a.pose === "meeting" || a.reading;
  const seated = a.pose !== "stand",
    working = a.pose === "work";
  const beat = time * 1.85 + a.id * 1.7,
    walk = Math.sin(a.step);
  const bounce = working
    ? Math.sin(time * 6) * 0.7
    : a.step
      ? Math.abs(walk) * 1.35
      : Math.sin(beat) * 0.35;
  const turn =
    a.direction === "left"
      ? -1.45
      : a.direction === "right"
        ? 1.45
        : a.direction === "up"
          ? Math.PI
          : yaw * 0.68;
  pose.makeRotationY(turn).setPosition(a.x, 0, a.y);
  let parent = pose;
  let target = mesh;
  function ball(
    x: number,
    y: number,
    z: number,
    rx: number,
    ry: number,
    rz: number,
    c: string,
    angle = 0,
  ) {
    const i = target.count++,
      s = Math.sin(angle),
      k = Math.cos(angle);
    part
      .set(k * rx, -s * ry, 0, x, s * rx, k * ry, 0, y, 0, 0, rz, z, 0, 0, 0, 1)
      .premultiply(parent);
    target.setMatrixAt(i, part);
    target.setColorAt(i, tint.set(c));
  }
  const bird = kind === "chick" || kind === "penguin";
  const slacks = "#343746",
    leather = "#362b30",
    linen = "#fff7ea";
  ball(1, 0.55, 0, 16, 0.45, 11, "#a38983");
  if (seated) pose.setPosition(a.x, 6, a.y);
  ball(Math.sin(beat) * 1.6, 19 + bounce, -8, 4, 4, 5, fur);
  // Half-extents match the unit-radius head geometry.
  target = tailoring;
  ball(0, 28 + bounce, 0, 11, 12, 7.5, shirt);
  ball(0, 32 + bounce, 7.5, 5.4, 8, 1, linen);
  if (lead) ball(-7, 32 + bounce, 8, 2, 2, 0.8, "#ffcb58", 0.78);
  if (tie) {
    const silk = kind === "dog" ? "#bc503c" : "#254459";
    ball(0, 30 + bounce, 8.6, 1.8, 6.5, 0.8, silk);
    ball(0, 35 + bounce, 9, 2, 2, 0.7, silk, 0.78);
  }
  for (const i of [-1, 1]) {
    const lift = Math.max(0, i * walk) * 3.8,
      z = i * walk * 5;
    if (seated) {
      ball(i * 5, 17, 6, 4.35, 4, 10, slacks);
      ball(i * 5, 9, 13, 4, 8, 4, slacks);
      ball(i * 5, 1, 15, 4.6, 2.9, 7, leather);
      const tap = working
        ? Math.sin(time * 16 + i * 1.5) * 1.7
        : Math.max(0, Math.sin(beat)) * 4;
      const h = working ? 33 : 23 + tap;
      ball(i * 12, 29, 4, 3.5, 6, 6, shirt);
      ball(i * 12, h - 2, working ? 12 : 8, 3.5, 3.8, 7, shirt);
      target = mesh;
      ball(i * 11, h + (working ? tap : 0), working ? 21 : 13, 3.5, 3, 4, fur);
      if (presenting && i === 1) {
        const lift = Math.sin(time * 4 + a.id) * 2;
        target = tailoring;
        ball(15, 36 + lift, 15, 8, 9, 1, linen, 0.12);
        for (let line = 0; line < 4; line++)
          ball(15, 41 + lift - line * 3, 13.7, 5, 0.6, 0.3, "#536893");
        target = mesh;
        ball(11, 29 + lift, 14, 4, 4, 4, fur);
      } else if (!working && i === 1) {
        ball(6, h, 14, 5, 5, 5, linen);
        ball(6, h + 4, 14, 4, 0.7, 4, "#704831");
      }
      target = tailoring;
    } else {
      ball(i * 5, 11 + lift, z, 4.35, 8, 5, slacks);
      ball(i * 5, 3 + lift, z + 1.8, 4.6, 2.9, 7.1, leather);
      ball(i * 12.8, 29 + bounce, -z, 3.25, 8.9, 4.6, shirt, i * 0.09);
      ball(i * 13.5, 21 + bounce, -z, 3.2, 1.3, 4.3, linen);
    }
    ball(i * 5, 30 + bounce, 8, 2, 8.3, 1, shirt, -i * 0.43);
    ball(i * 3.8, 35 + bounce, 9, 1.65, 3.8, 0.9, linen, -i * 0.65);
    target = mesh;
    if (!seated) ball(i * 13.6, 18 + bounce, -z, 3.3, 3.6, 4, fur);
    target = tailoring;
  }
  if (!tie) {
    ball(6, 29 + bounce, 9, 2.8, 3.4, 0.65, linen);
    ball(6, 31 + bounce, 9.8, 2.7, 1, 0.3, "#68a99f");
  }
  target = mesh;
  if (working && !presenting) {
    target = tailoring;
    for (let j = 0; j < 4; j++) {
      const w = 5 + ((Math.floor(time * 6) + j * 4) % 16);
      ball(
        13 - w / 2,
        42 + j * 4,
        39,
        w / 2,
        0.9,
        0.6,
        j % 2 ? "#71ffb4" : "#86eaff",
      );
    }
    target = mesh;
  }
  // Tilt the face toward the elevated camera, keeping ears and muzzle attached.
  face
    .makeRotationX(working ? 0.15 + 0.06 * Math.sin(time * 3) : -0.36)
    .multiply(
      part.makeRotationY(
        seated ? Math.sin(beat * 0.44) * (working ? 0.13 : 0.35) : 0,
      ),
    )
    .multiply(part.makeScale(0.73, 0.78, 0.77))
    .setPosition(0, 50 + bounce, 0)
    .premultiply(pose);
  parent = face;
  ball(0, 0, 0, 21, 17.5, 17, fur);

  if (a.pose === "meeting")
    ball(0, -9, 17.5, 3, 1.6 + Math.sin(time * 7 + a.id), 1, ink);
  if (kind === "penguin") ball(0, -3, 9, 17, 13, 10, cream);
  if (kind === "chick") {
    for (const i of [-1, 0, 1])
      ball(i * 5, 17 + (i === 0 ? 3 : 0), 1, 4, 6, 4, accent, -i * 0.45);
  }
  if (kind === "cow") ball(-9, 5, 11, 9, 10, 5, accent, -0.35);
  if (kind === "cat")
    for (const i of [-1, 0, 1]) ball(i * 5, 12, 10, 1.7, 4, 2, accent);
  const blinking = (time + (a.id + 1) * 0.71) % 4.4 < 0.13;
  for (const i of [-1, 1]) {
    const flop = Math.sin(beat + i) * 0.035 + walk * 0.045;
    if (kind === "fox") {
      ball(i * 14, 15, 0, 7, 12, 5, accent, -i * 0.38);
      ball(i * 14, 14, 4, 4, 9, 2, cream, -i * 0.38);
      ball(i * 10, -6, 12, 9, 5, 4, cream, i * 0.3);
    }
    if (kind === "koala") {
      ball(i * 20, 10, 0, 11, 11, 7, fur);
      ball(i * 20, 10, 5, 8, 8, 4, cream);
    }
    if (kind === "rabbit") {
      ball(i * 10, 21, 0, 6, 14, 5, fur, -i * 0.19 + flop);
      ball(i * 10, 22, 4, 3.2, 10, 2, accent, -i * 0.19 + flop);
    }
    if (kind === "dog") {
      ball(i * 19, 1, 1, 6.3, 13, 7, accent, i * 0.29 + flop);
    }
    if (kind === "cow") {
      ball(i * 13, 15, -2, 3.6, 7, 4, "#ffb450", -i * 0.28);
      ball(i * 20, 9, 1, 8, 5, 6, accent, -i * 0.28);
      ball(i * 21, 9, 5, 4, 2, 2, blush, -i * 0.28);
    }
    if (kind === "bear" || kind === "panda") {
      ball(i * 15, 13, 0, 8, 8, 7, kind === "panda" ? accent : fur);
      if (kind === "bear") ball(i * 15, 13, 5, 5, 5, 3, accent);
      else ball(i * 9, 0, 14, 6, 7, 3, accent, -i * 0.55);
    }
    if (kind === "cat" || kind === "pig") {
      ball(i * 14, 12, 0, 6.5, 10, 6, kind === "pig" ? accent : fur, -i * 0.38);
      ball(i * 14, 14, 4, 3, 5, 2, blush, -i * 0.38);
    }
    const eyeZ = kind === "penguin" ? 18 : kind === "panda" ? 17 : 16;
    const frame = kind === "panda" ? "#baaea2" : ink;
    ball(i * 8, 1, eyeZ, 1.9, blinking ? 0.42 : 1.95, 1.25, ink);
    ball(i * 8.4, 5.6, eyeZ - 0.9, 3.7, 0.72, 1.3, frame, i * 0.085);
    if (glasses) {
      target = tailoring;
      for (const v of [-1, 1]) {
        ball(i * 8, 1 + v * 4, 18, 6.1, 0.65, 0.7, ink);
        ball(i * 8 + v * 5.6, 1, 18, 0.65, 4, 0.7, ink);
      }
      ball(i * 16, 3, 12, 0.75, 0.8, 6.6, ink);
      target = mesh;
    }
    if (kind === "seal" || kind === "cat")
      for (const v of [-1, 1])
        ball(i * 16, -5 + v * 2, 12, 5, 0.55, 1, ink, i * v * 0.18);
  }
  if (glasses) ball(0, 2.4, 18, 3.5, 0.8, 0.7, ink);
  if (bird) {
    ball(0, -4, 18, 5.7, 3, 4, citrus);
    ball(0, -6, 18, 4, 2, 3, "#ed6625");
  } else if (kind === "cow" || kind === "pig") {
    ball(0, -6, 17, 9, 6, 4, "#d68f87");
    for (const i of [-1, 1]) ball(i * 3.6, -6, 21, 1.25, 1.65, 1, "#813f4c");
  } else {
    for (const i of [-1, 1]) ball(i * 3, -5, 16, 4.6, 4, 3, cream);
    ball(
      0,
      -3,
      19,
      kind === "koala" ? 5 : kind === "rabbit" ? 2 : 3,
      kind === "koala" ? 6 : 2,
      1.6,
      kind === "rabbit" ? "#975e54" : ink,
    );
    ball(0, -8, 17.8, 3, 0.55, 0.75, "#553a35");
  }
}
