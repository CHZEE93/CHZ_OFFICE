import type { RecordItem } from "./records";
export type Dispatch = { id: number; task: string; edit: boolean };
export type Mission = {
  leader: number;
  text: string;
  stage: string;
  busy: boolean;
  calls: number;
  tasks: Dispatch[];
  events: {
    id: number;
    kind: string;
    content: string;
    at: number;
    author: string;
    body?: string;
    code?: RecordItem["code"];
  }[];
};
