import type { CreateApplicationBody } from '../contracts/api-v1.js';
import type { JobQuestion } from '../domain/model.js';

type SuppliedAnswer = CreateApplicationBody['answers'][number];

export function questionConditionMatches(question: JobQuestion, answers: ReadonlyMap<string, SuppliedAnswer>): boolean {
  if (!question.condition) return true;
  const controlling = answers.get(question.condition.questionId)?.value;
  if (controlling === undefined) return false;
  if (question.condition.operator === 'equals') return controlling === question.condition.value;
  if (question.condition.operator === 'not_equals') return controlling !== question.condition.value;
  if (Array.isArray(controlling)) return controlling.includes(String(question.condition.value));
  return String(controlling).includes(String(question.condition.value));
}

export function visibleApplicationQuestions(questions: readonly JobQuestion[], answers: readonly SuppliedAnswer[]): JobQuestion[] {
  const indexed = new Map(answers.map((answer) => [answer.questionId, answer]));
  return [...questions]
    .sort((left, right) => left.position - right.position)
    .filter((question) => questionConditionMatches(question, indexed));
}
