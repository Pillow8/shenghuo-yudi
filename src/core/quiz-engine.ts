import { archetypes } from '../data/archetypes';
import type { Archetype, StatusBars } from '../data/archetypes';
import { questions } from '../data/questions';

export interface AxisScores {
  cash: number;
  time: number;
  certainty: number;
  safety: number;
}

type Weights = readonly [number, number, number, number];

const weights: Record<keyof AxisScores, Readonly<Partial<Record<number, Weights>>>> = {
  cash: { 1: [-1, 0, 1, 1], 4: [4, 2, -2, -4], 5: [0, 0, 0, -3] },
  time: { 2: [4, -2, -5, 4], 3: [3, -1, -4, 2], 6: [1, -3, 0, -1] },
  certainty: { 3: [0, 0, 0, -3], 5: [5, 2, -5, -4], 6: [3, 1, -4, -2] },
  safety: { 1: [-1, 0, 1, 3], 7: [5, 2, -2, -5] },
};

export function isAnswer(answer: unknown): answer is number {
  return typeof answer === 'number' && Number.isInteger(answer) && answer >= 0 && answer <= 3;
}

export function scoreAnswers(answers: readonly number[]): AxisScores {
  const totals = { cash: 0, time: 0, certainty: 0, safety: 0 };
  for (const axis of Object.keys(totals) as (keyof AxisScores)[]) {
    answers.forEach((answer, index) => {
      if (isAnswer(answer)) totals[axis] += weights[axis][index]?.[answer] ?? 0;
    });
  }
  return totals;
}

export function selectArchetype(scores: AxisScores): Archetype {
  const index = (scores.cash < 0 ? 8 : 0) + (scores.certainty < 0 ? 4 : 0)
    + (scores.time < 0 ? 2 : 0) + (scores.safety < 0 ? 1 : 0);
  return archetypes[index];
}

export function getQuizResult(answers: readonly number[]): Archetype | undefined {
  if (answers.length !== questions.length || !Array.from(answers).every(isAnswer)) return;
  return selectArchetype(scoreAnswers(answers));
}

function bar(value: number): number {
  return Math.max(8, Math.min(98, value));
}

export function getStatusBars(answers: readonly number[]): StatusBars {
  const { cash, time, certainty, safety } = scoreAnswers(answers);
  return {
    wallet: bar(54 + cash * 5),
    energy: bar(55 + time * 4),
    peace: bar(55 + certainty * 3 + safety * 3),
  };
}

export function getQuestionBars(answers: readonly number[], step: number): StatusBars {
  return getStatusBars(answers.slice(0, step));
}
