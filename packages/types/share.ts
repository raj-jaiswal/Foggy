import type { ApiResult } from './index.ts';

export type ShareSnapshot = {
  verdictLine: string;
  placeLabel: string;
  date: string;
  attribution: string;
} & (
  | {kind: 'connection'; chance: number | null}
  | {kind: 'wake'; chance: null; wakeTime: string}
);

export type ShareCreated = ApiResult<{token:string; pageUrl?:string; imageUrl:string}>;
export type ShareImage = ApiResult<{imageUrl:string}>;
export type SharedCard = ApiResult<{snapshot:ShareSnapshot; imageUrl:string}>;
