import assert from 'node:assert/strict';
import test from 'node:test';
import { questionConditionMatches, visibleApplicationQuestions } from '../lib/application/application-questionnaire.js';
import type { JobQuestion } from '../lib/domain/model.js';

const questions: JobQuestion[] = [
  { id: 'q-control', jobId: 'job-1', prompt: 'سابقه دارید؟', type: 'boolean', required: true, position: 0 },
  { id: 'q-years', jobId: 'job-1', prompt: 'چند سال؟', type: 'number', required: true, position: 1, condition: { questionId: 'q-control', operator: 'equals', value: true } },
  { id: 'q-shift', jobId: 'job-1', prompt: 'شیفت', type: 'multiple_choice', required: false, position: 2, condition: { questionId: 'q-tags', operator: 'contains', value: 'شب' } },
];

test('conditional questions stay hidden until their controlling answer matches', () => {
  assert.deepEqual(visibleApplicationQuestions(questions, []).map((item) => item.id), ['q-control']);
  assert.deepEqual(visibleApplicationQuestions(questions, [{ questionId: 'q-control', value: false }]).map((item) => item.id), ['q-control']);
  assert.deepEqual(visibleApplicationQuestions(questions, [{ questionId: 'q-control', value: true }]).map((item) => item.id), ['q-control', 'q-years']);
});

test('contains condition supports multiple-choice controlling values', () => {
  const supplied = new Map([['q-tags', { questionId: 'q-tags', value: ['صبح', 'شب'] }]]);
  assert.equal(questionConditionMatches(questions[2], supplied), true);
  supplied.set('q-tags', { questionId: 'q-tags', value: ['صبح'] });
  assert.equal(questionConditionMatches(questions[2], supplied), false);
});

test('question order follows the employer-defined position', () => {
  const reordered = [questions[2], questions[0], questions[1]];
  assert.deepEqual(visibleApplicationQuestions(reordered, []).map((item) => item.id), ['q-control']);
});
