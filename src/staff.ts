export const departments = ["리서치팀", "기획팀", "개발팀"];
// Keep existing IDs stable for stored results. Seats 0, 1, 2 are front, rear left, rear right.
export const staff = [
  { name: "루미", role: "리서처", dept: 0, seat: 0 },
  { name: "모모", role: "기획자", dept: 1, seat: 0 },
  { name: "코비", role: "개발자", dept: 2, seat: 0 },
  { name: "하루", role: "데이터 분석가", dept: 0, seat: 1 },
  { name: "소라", role: "시장 조사원", dept: 0, seat: 2 },
  { name: "보리", role: "콘텐츠 기획자", dept: 1, seat: 1 },
  { name: "유나", role: "UX 디자이너", dept: 1, seat: 2 },
  { name: "테오", role: "백엔드 개발자", dept: 2, seat: 1 },
  { name: "리오", role: "QA 엔지니어", dept: 2, seat: 2 },
];
export const centers = [176, 504, 832];
export const seats = centers.map((x) => [
  { x, y: 316 },
  { x: x - 80, y: 156 },
  { x: x + 80, y: 156 },
]);
