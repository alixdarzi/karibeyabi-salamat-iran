import type { JobQuestion } from '../domain/model.js';

export const DEMO_APPLICATION_QUESTIONS: Readonly<Record<string, readonly JobQuestion[]>> = {
  icu: [
    { id: 'icu-q-experience', jobId: 'icu', prompt: 'آیا سابقه کار در بخش ICU دارید؟', type: 'boolean', required: true, position: 0 },
    { id: 'icu-q-years', jobId: 'icu', prompt: 'چند سال سابقه مستقیم در ICU دارید؟', type: 'number', required: true, position: 1, condition: { questionId: 'icu-q-experience', operator: 'equals', value: true } },
    { id: 'icu-q-shifts', jobId: 'icu', prompt: 'کدام شیفت‌ها برای شما مناسب است؟', type: 'multiple_choice', required: true, position: 2, options: ['صبح', 'عصر', 'شب'] },
    { id: 'icu-q-start', jobId: 'icu', prompt: 'از چه تاریخی آماده شروع هستید؟', type: 'date', required: false, position: 3 },
    { id: 'icu-q-note', jobId: 'icu', prompt: 'نکته‌ای هست که مرکز پیش از بررسی بداند؟', type: 'long_text', required: false, position: 4 },
    { id: 'icu-q-file', jobId: 'icu', prompt: 'اگر مدرک تکمیلی ICU دارید، پیوست کنید.', type: 'file', required: false, position: 5 },
  ],
};

export function demoQuestionsForJob(jobId: string): JobQuestion[] {
  return (DEMO_APPLICATION_QUESTIONS[jobId] ?? []).map((question) => ({
    ...question,
    options: question.options ? [...question.options] : undefined,
    condition: question.condition ? { ...question.condition } : undefined,
  }));
}
