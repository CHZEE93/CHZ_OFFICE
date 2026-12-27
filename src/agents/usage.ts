export type Usage = {
  total: number;
  input?: number;
  output?: number;
  cached?: number;
  model?: string;
  context?: number;
  window?: number;
  limits?: { used: number; minutes?: number; reset?: number }[];
};
export type Measurement = {
  agent: number;
  at: number;
  source: string;
  usage: Usage;
  key: string;
};
