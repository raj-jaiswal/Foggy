import type { ConnectionEvaluationRequest } from '@foggy/types';
import { CONNECTION_EVALUATION_DEFAULTS } from './demoInputs';

export interface ConnectionFormState {
  train1Id: string;
  train2Id: string;
  serviceDate: string;
  interchange: string;
  walkMinutes: string;
  boardingBuffer: string;
}

const defaults = CONNECTION_EVALUATION_DEFAULTS;
export const INITIAL_CONNECTION_FORM: ConnectionFormState = {
  train1Id: defaults.train1Id,
  train2Id: defaults.train2Id,
  serviceDate: defaults.serviceDate,
  interchange: defaults.interchange,
  walkMinutes: String(defaults.walkMinutes),
  boardingBuffer: String(defaults.boardingBuffer),
};

function minutes(raw: string) {
  const text = raw.trim();
  return /^\d+$/.test(text) && Number(text) <= 180 ? Number(text) : null;
}

export function connectionRequest(form: ConnectionFormState): ConnectionEvaluationRequest | null {
  const train1Id = form.train1Id.trim();
  const train2Id = form.train2Id.trim();
  const interchange = form.interchange.trim();
  const { serviceDate } = form;
  const walkMinutes = minutes(form.walkMinutes);
  const boardingBuffer = minutes(form.boardingBuffer);
  if (![train1Id, train2Id].every(id => /^[a-zA-Z0-9-]{1,10}$/.test(id)) ||
      !/^[a-zA-Z]{2,5}$/.test(interchange) || walkMinutes === null || boardingBuffer === null ||
      !/^\d{4}-\d{2}-\d{2}$/.test(serviceDate) || serviceDate.startsWith('0000-')) return null;
  const date = new Date(serviceDate);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== serviceDate) return null;
  return {
    train1Id: train1Id.toUpperCase(),
    train2Id: train2Id.toUpperCase(),
    serviceDate,
    interchange: interchange.toUpperCase(),
    walkMinutes,
    boardingBuffer,
  };
}
