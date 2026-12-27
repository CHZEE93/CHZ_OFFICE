import type { Measurement } from "./usage";
import type { RecordItem } from "./records";
export type Dispatch = { id: number; task: string; edit: boolean };
export type Mission = {
  leader: number;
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
