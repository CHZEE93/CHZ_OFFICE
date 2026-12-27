import type { Measurement } from "./usage";
import type { RecordItem } from "./records";
export type Dispatch = {
  id: number;
  task: string;
  edit: boolean;
  manager?: number;
  after?: number[];
  acceptance?: string;
  feedback?: string;
  attempt?: number;
  phase?:
    | "선행 업무 대기"
    | "수정 중"
    | "검수 통과"
    | "대기"
    | "진행 중"
    | "팀장 검토"
    | "최종 검토"
    | "실패"
    | "중단";
};
export type Mission = {
  leader: number;
  limit?: number;
  parallel?: number;
  groups?: { lead: number; brief: string; phase: string }[];
  text: string;
  stage: string;
  busy: boolean;
  calls: number;
  measurements?: Measurement[];
  tasks: Dispatch[];
  activity?: { id: number; at: number; detail: string }[];
  events: {
    id: number;
    kind: string;
    content: string;
    at: number;
    author: string;
    engine?: string;
    body?: string;
    code?: RecordItem["code"];
  }[];
};
export type Interrupted = Pick<
  Mission,
  "leader" | "text" | "stage" | "tasks"
> & { room: string; reason: string };
