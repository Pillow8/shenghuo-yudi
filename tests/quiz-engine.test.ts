import { describe, expect, it } from 'vitest';
import { questions } from '../src/data/questions';
import { getQuestionBars, getQuizResult, getStatusBars, scoreAnswers, selectArchetype } from '../src/core/quiz-engine';

describe('quiz scoring', () => {
  it('enumerates all 65,536 paths and reaches all sixteen profiles without relying on ties', () => {
    expect(questions).toHaveLength(8);
    expect(questions.every((question) => question.options.length === 4)).toBe(true);
    const counts = Array<number>(16).fill(0);
    const strict = Array<number>(16).fill(0);

    for (let path = 0; path < 4 ** questions.length; path++) {
      const answers = Array.from({ length: questions.length }, (_, index) => (path >>> (index * 2)) & 3);
      const scores = scoreAnswers(answers);
      const result = getQuizResult(answers)!;
      counts[result.id - 1]++;
      if (Object.values(scores).every((score) => Number.isInteger(score) && score !== 0)) {
        strict[result.id - 1]++;
      }
    }

    expect(counts.reduce((sum, count) => sum + count, 0)).toBe(65_536);
    expect(counts).toEqual([3672, 2856, 3816, 2968, 5304, 4008, 4616, 3480, 3672, 2856, 3816, 2968, 6360, 5064, 5608, 4472]);
    expect(strict).toEqual([2520, 1960, 3024, 2352, 3492, 2668, 3748, 2860, 2520, 1960, 3024, 2352, 5112, 4072, 5608, 4472]);
    expect(strict.every((count) => count > 0)).toBe(true);
  });

  it('gives every supplied question its exact integer weights and treats all ties as nonnegative', () => {
    const isolated = [
      [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]],
      [[-1, 0, 0, -1], [0, 0, 0, 0], [1, 0, 0, 1], [1, 0, 0, 3]],
      [[0, 4, 0, 0], [0, -2, 0, 0], [0, -5, 0, 0], [0, 4, 0, 0]],
      [[0, 3, 0, 0], [0, -1, 0, 0], [0, -4, 0, 0], [0, 2, -3, 0]],
      [[4, 0, 0, 0], [2, 0, 0, 0], [-2, 0, 0, 0], [-4, 0, 0, 0]],
      [[0, 0, 5, 0], [0, 0, 2, 0], [0, 0, -5, 0], [-3, 0, -4, 0]],
      [[0, 1, 3, 0], [0, -3, 1, 0], [0, 0, -4, 0], [0, -1, -2, 0]],
      [[0, 0, 0, 5], [0, 0, 0, 2], [0, 0, 0, -2], [0, 0, 0, -5]],
    ];
    for (const [index, options] of isolated.entries()) {
      for (const [answer, expected] of options.entries()) {
        expect(Object.values(scoreAnswers([...Array<number>(index).fill(-1), answer]))).toEqual(expected);
      }
    }
    expect(selectArchetype({ cash: 0, time: 0, certainty: 0, safety: 0 }).id).toBe(1);
  });

  it('lets the second answer cross both cash and safety boundaries', () => {
    const lower = [0, 0, 0, 0, 1, 3, 0, 2];
    const higher = [0, 3, 0, 0, 1, 3, 0, 2];
    expect(scoreAnswers(lower)).toMatchObject({ cash: -2, safety: -3 });
    expect(scoreAnswers(higher)).toMatchObject({ cash: 0, safety: 1 });
    expect(getQuizResult(lower)?.id).toBe(14);
    expect(getQuizResult(higher)?.id).toBe(5);
  });

  it('lets the sixth answer change income certainty and cash headroom independently', () => {
    const stable = [0, 1, 0, 0, 1, 0, 0, 0];
    const irregular = [0, 1, 0, 0, 1, 2, 0, 0];
    const missing = [0, 1, 0, 0, 1, 3, 0, 0];
    expect([stable, irregular, missing].map((answers) => {
      const { cash, certainty } = scoreAnswers(answers);
      return [cash, certainty, getQuizResult(answers)?.id];
    })).toEqual([[2, 8, 1], [2, -2, 5], [-1, -1, 13]]);
  });

  it('uses only the preceding prefix when going back and withholds incomplete results', () => {
    const answers = [2, 0, 2, 1, 3, 3, 2, 3];
    expect(getQuestionBars(answers, 5)).toEqual(getStatusBars(answers.slice(0, 5)));
    expect(getQuestionBars(answers, 5)).not.toEqual(getStatusBars(answers.slice(0, 6)));
    expect(getQuestionBars(answers, 0)).toEqual(getStatusBars([]));
    const changedTail = [2, 0, 2, 1, 3, 0, 0, 0];
    expect(getQuestionBars(changedTail, 5)).toEqual(getQuestionBars(answers, 5));
    expect(getQuizResult(answers.slice(0, 7))).toBeUndefined();
    expect(getQuizResult([...answers.slice(0, 7), 4])).toBeUndefined();
  });
});
