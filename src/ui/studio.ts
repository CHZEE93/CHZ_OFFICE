import {
  layout,
  apply,
  standard,
  stations,
  zones,
  place,
  decor,
} from "../world/layout";
import { paintOffice } from "../world/map";
import { staff, departments } from "../staff";
import { team } from "../agents/team";
import "./studio.css";

export function studio(stop: () => void, redraw: () => void) {
  const dialog = document.createElement("dialog");
  dialog.id = "studio";
  dialog.ariaLabel = "사무실 편집";
  dialog.innerHTML = `<div class="studioTop"><b>사무실 편집</b><button class="cancel">닫기</button></div>
 <div class="studioGrid"><div><canvas width="1008" height="640" aria-label="책상 배치 미리보기"></canvas><p>책상을 끌거나 선택한 후 방향 버튼으로 옮기세요. 통로와 출입구는 비워 둡니다.</p></div>
 <section><h3>업무 공간</h3>
 <label>바닥<select id="floorTone"><option>오트밀</option><option>민트</option><option>블루 그레이</option></select></label>
 <label>회의실 깊이<select id="roomSize"><option>기본</option><option>넓게</option><option>최대</option></select></label>
 <label><input type="checkbox" id="partitions"> 팀 사이 칸막이</label> <label><input type="checkbox" id="green"> 화분 배치</label>
 <h3>좌석과 장식</h3>
 <label>책상<select id="station"></select></label>
 <label>소속 팀 구역<select id="zoneSlot"><option>왼쪽</option><option>가운데</option><option>오른쪽</option></select></label>
 <label>책상 장식<select id="deskItem"></select></label>
 <div class="arrows"><button aria-label="왼쪽 이동">←</button><button aria-label="위로 이동">↑</button><button aria-label="아래로 이동">↓</button><button aria-label="오른쪽 이동">→</button></div>
 </section></div>
 <div class="studioTop"><button class="reset">기본 배치</button><span role="status"></span><button class="commit">배치 저장</button></div>`;
  document.body.append(dialog);
  const get = <T extends HTMLElement = HTMLElement>(s: string) =>
    dialog.querySelector<T>(s)!;
  const canvas = get<HTMLCanvasElement>("canvas"),
    ctx = canvas.getContext("2d")!;
  const [floor, depth, station, zone, item] = dialog.querySelectorAll("select");
  const [walls, plants] = dialog.querySelectorAll("input");
  decor.forEach((name) => item.add(new Option(name)));
  let draft = structuredClone(layout),
    i = 0;
  const status = get("[role=status]");
  function draw() {
    paintOffice(ctx, draft);
    const dept = Math.floor(i / 3);
    floor.selectedIndex = draft.floor;
    depth.selectedIndex = draft.depth / 16;
    walls.checked = draft.walls;
    plants.checked = draft.plants;
    station.selectedIndex = i;
    zone.selectedIndex = draft.zones[dept];
    item.selectedIndex = draft.desks[i].style;
    ctx.textAlign = "center";
    ctx.font = "bold 21px system-ui";
    zones(draft).forEach((x, d) => {
      ctx.fillStyle = "#263656";
      ctx.fillRect(x - 62, 30, 124, 34);
      ctx.fillStyle = "white";
      ctx.fillText(departments[d], x, 55);
    });
    stations(draft)
      .flat()
      .forEach(({ x, y }, index) => {
        ctx.fillStyle = index === i ? "#624fc9" : "#283858";
        ctx.fillRect(x - 46, y + 31, 92, 28);
        ctx.fillStyle = "white";
        ctx.fillText(
          station.options[index].text.split(" · ").at(-1)!,
          x,
          y + 53,
          85,
        );
        if (index === i) {
          ctx.strokeStyle = "#7555f5";
          ctx.lineWidth = 5;
          ctx.strokeRect(x - 72, y - 68, 144, 98);
        }
      });
    status.textContent = team.some((a) => a.busy)
      ? "업무 종료 후 저장할 수 있습니다."
      : "";
  }
  function move(x: number, y: number) {
    Object.assign(draft.desks[i], place(i, x, y));
    draw();
  }
  floor.onchange = () => {
    draft.floor = floor.selectedIndex;
    draw();
  };
  depth.onchange = () => {
    draft.depth = depth.selectedIndex * 16;
    draw();
  };
  walls.onchange = () => {
    draft.walls = walls.checked;
    draw();
  };
  plants.onchange = () => {
    draft.plants = plants.checked;
    draw();
  };
  station.onchange = () => {
    i = station.selectedIndex;
    draw();
  };
  item.onchange = () => {
    draft.desks[i].style = item.selectedIndex;
    draw();
  };
  zone.onchange = () => {
    const a = Math.floor(i / 3),
      b = draft.zones.indexOf(zone.selectedIndex);
    [draft.zones[a], draft.zones[b]] = [draft.zones[b], draft.zones[a]];
    draw();
  };
  dialog.querySelectorAll<HTMLButtonElement>(".arrows button").forEach(
    (b, j) =>
      (b.onclick = () => {
        const d = draft.desks[i];
        move(d.x + [-8, 0, 0, 8][j], d.y + [0, -8, 8, 0][j]);
      }),
  );
  function point(e: PointerEvent) {
    const r = canvas.getBoundingClientRect();
    return [
      ((e.clientX - r.left) * 1008) / r.width,
      ((e.clientY - r.top) * 640) / r.height,
    ];
  }
  let dx = 0,
    dy = 0;
  canvas.onpointerdown = (e) => {
    const [x, y] = point(e);
    const index = stations(draft)
      .flat()
      .findIndex(
        (p) => Math.abs(x - p.x) < 71 && y >= p.y - 67 && y <= p.y + 59,
      );
    if (index < 0) return;
    i = index;
    dx = x - draft.desks[i].x;
    dy = y - draft.desks[i].y;
    canvas.setPointerCapture(e.pointerId);
    draw();
  };
  canvas.onpointermove = (e) => {
    if (canvas.hasPointerCapture(e.pointerId)) {
      const [x, y] = point(e);
      move(x - dx, y - dy);
    }
  };
  get(".reset").onclick = () => {
    draft = standard();
    draw();
  };
  get(".cancel").onclick = () => dialog.close();
  get(".commit").onclick = () => {
    if (team.some((a) => a.busy)) {
      draw();
      return;
    }
    apply(draft);
    redraw();
    dialog.close();
  };
  document.getElementById("editOffice")!.onclick = () => {
    stop();
    draft = structuredClone(layout);
    station.replaceChildren();
    i = 0;
    draft.desks.forEach((_, j) => {
      const d = Math.floor(j / 3);
      const m = staff.find((a) => a.dept === d && a.seat === j % 3);
      station.add(
        new Option(
          departments[d] + " " + ((j % 3) + 1) + " · " + (m?.name ?? "빈자리"),
        ),
      );
    });
    draw();
    dialog.showModal();
  };
}
