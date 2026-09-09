'use client';

import { ChangeEvent, FormEvent, useMemo, useState } from 'react';
import type { CreateApplicationBody, CreateUploadTicketBody } from '../lib/contracts/api-v1';
import type { JobQuestion } from '../lib/domain/model';
import { questionConditionMatches } from '../lib/application/application-questionnaire';
import useModalFocus from './use-modal-focus';

type ApplicationAnswerInput = CreateApplicationBody['answers'][number];
type AnswerValue = ApplicationAnswerInput['value'];
type DraftAnswer = { value?: AnswerValue; fileId?: string; fileName?: string };

type ApplicationFormProps = {
  jobTitle: string;
  employer: string;
  mode: 'demo' | 'operational';
  questions: JobQuestion[];
  resumeLabel: string;
  onClose: () => void;
  onSubmit: (answers: ApplicationAnswerInput[]) => Promise<void>;
};

function conditionMatches(question: JobQuestion, answers: Record<string, DraftAnswer>): boolean {
  const supplied = new Map(Object.entries(answers).filter((entry): entry is [string, DraftAnswer & { value: AnswerValue }] => entry[1].value !== undefined).map(([questionId, answer]) => [questionId, { questionId, value: answer.value, fileId: answer.fileId }]));
  return questionConditionMatches(question, supplied);
}

function isEmpty(question: JobQuestion, answer?: DraftAnswer): boolean {
  if (!answer) return true;
  if (question.type === 'file') return !answer.fileId;
  if (Array.isArray(answer.value)) return answer.value.length === 0;
  if (typeof answer.value === 'string') return answer.value.trim().length === 0;
  return answer.value === undefined;
}

function typeLabel(type: JobQuestion['type']): string {
  const labels: Record<JobQuestion['type'], string> = {
    short_text: 'پاسخ کوتاه', long_text: 'پاسخ توضیحی', number: 'عدد', boolean: 'بله یا خیر',
    single_choice: 'یک انتخاب', multiple_choice: 'چند انتخاب', date: 'تاریخ', file: 'فایل خصوصی',
  };
  return labels[type];
}

function applicationAnswers(questions: JobQuestion[], answers: Record<string, DraftAnswer>): ApplicationAnswerInput[] {
  return questions.filter((question) => conditionMatches(question, answers) && !isEmpty(question, answers[question.id])).map((question) => {
    const answer = answers[question.id]!;
    if (question.type === 'file') return { questionId: question.id, value: 'private_file', fileId: answer.fileId };
    return { questionId: question.id, value: answer.value! };
  });
}

export default function ApplicationForm({ jobTitle, employer, mode, questions, resumeLabel, onClose, onSubmit }: ApplicationFormProps) {
  const [answers, setAnswers] = useState<Record<string, DraftAnswer>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [generalError, setGeneralError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [uploadingQuestionId, setUploadingQuestionId] = useState<string | null>(null);
  const dialogRef = useModalFocus<HTMLElement>(onClose);
  const orderedQuestions = useMemo(() => [...questions].sort((left, right) => left.position - right.position), [questions]);
  const visibleQuestions = orderedQuestions.filter((question) => conditionMatches(question, answers));
  const completedCount = visibleQuestions.filter((question) => !isEmpty(question, answers[question.id])).length;
  const busy = submitting || uploadingQuestionId !== null;

  function updateAnswer(questionId: string, next: DraftAnswer) {
    setAnswers((current) => ({ ...current, [questionId]: next }));
    setErrors((current) => {
      if (!current[questionId]) return current;
      const copy = { ...current };
      delete copy[questionId];
      return copy;
    });
    setGeneralError('');
  }

  async function uploadFile(question: JobQuestion, event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    const extension = file.name.toLocaleLowerCase('fa').split('.').pop();
    const contentType = file.type === 'image/jpg' ? 'image/jpeg' : file.type || (extension === 'pdf' ? 'application/pdf' : extension === 'png' ? 'image/png' : ['jpg', 'jpeg'].includes(extension ?? '') ? 'image/jpeg' : '');
    if (!['application/pdf', 'image/jpeg', 'image/png'].includes(contentType)) {
      setErrors((current) => ({ ...current, [question.id]: 'فقط PDF، JPEG یا PNG پذیرفته می‌شود.' }));
      input.value = '';
      return;
    }
    if (file.size <= 0 || file.size > 10 * 1024 * 1024) {
      setErrors((current) => ({ ...current, [question.id]: 'حجم فایل باید حداکثر ۱۰ مگابایت باشد.' }));
      input.value = '';
      return;
    }
    if (mode === 'demo') {
      updateAnswer(question.id, { value: 'private_file', fileId: `demo-${question.id}`, fileName: file.name });
      input.value = '';
      return;
    }
    setUploadingQuestionId(question.id);
    setGeneralError('');
    try {
      const bytes = await file.arrayBuffer();
      const digest = await crypto.subtle.digest('SHA-256', bytes);
      const sha256 = Array.from(new Uint8Array(digest), (item) => item.toString(16).padStart(2, '0')).join('');
      const ticketBody: CreateUploadTicketBody = { purpose: 'application_answer', filename: file.name, contentType, sizeBytes: file.size, sha256 };
      const ticketResponse = await fetch('/api/v1/private-files/upload-tickets', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(ticketBody),
      });
      const ticketResult = await ticketResponse.json() as { data?: { fileId: string; uploadUrl: string }; error?: { message?: string } };
      if (!ticketResponse.ok || !ticketResult.data) throw new Error(ticketResult.error?.message || 'بلیت بارگذاری ساخته نشد.');
      const uploadResponse = await fetch(ticketResult.data.uploadUrl, {
        method: 'PUT', headers: { 'Content-Type': contentType, Accept: 'application/json' }, body: bytes,
      });
      const uploadResult = await uploadResponse.json() as { data?: { fileId: string }; error?: { message?: string } };
      if (!uploadResponse.ok || !uploadResult.data) throw new Error(uploadResult.error?.message || 'بارگذاری فایل کامل نشد.');
      updateAnswer(question.id, { value: 'private_file', fileId: uploadResult.data.fileId, fileName: file.name });
    } catch (error) {
      setErrors((current) => ({ ...current, [question.id]: error instanceof Error && error.message ? error.message : 'بارگذاری فایل ممکن نشد.' }));
    } finally {
      setUploadingQuestionId(null);
      input.value = '';
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextErrors: Record<string, string> = {};
    for (const question of visibleQuestions) {
      const answer = answers[question.id];
      if (question.required && isEmpty(question, answer)) nextErrors[question.id] = 'پاسخ این سؤال اجباری است.';
      if (question.type === 'number' && answer?.value !== undefined && (typeof answer.value !== 'number' || !Number.isFinite(answer.value))) nextErrors[question.id] = 'یک عدد معتبر وارد کنید.';
    }
    if (uploadingQuestionId) nextErrors[uploadingQuestionId] = 'تا پایان بارگذاری فایل صبر کنید.';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      setGeneralError('چند پاسخ نیاز به تکمیل دارد.');
      window.requestAnimationFrame(() => document.getElementById(`application-question-${Object.keys(nextErrors)[0]}`)?.focus());
      return;
    }
    setSubmitting(true);
    setGeneralError('');
    try {
      await onSubmit(applicationAnswers(visibleQuestions, answers));
    } catch (error) {
      setGeneralError(error instanceof Error && error.message ? error.message : 'ارسال درخواست ممکن نشد. دوباره تلاش کنید.');
      setSubmitting(false);
    }
  }

  return (
    <div className="application-form-overlay" onMouseDown={(event) => { if (!busy && event.currentTarget === event.target) onClose(); }}>
      <section ref={dialogRef} className="application-form-dialog" role="dialog" aria-modal="true" aria-labelledby="application-form-title" tabIndex={-1} aria-busy={busy}>
        <header className="application-form-header"><div><span>مرحله نهایی درخواست</span><h2 id="application-form-title">{jobTitle}</h2><p>{employer}</p></div><button type="button" onClick={onClose} disabled={busy} aria-label="بستن فرم درخواست">×</button></header>
        <div className="application-form-summary"><span aria-hidden="true">رز</span><div><strong>رزومه همراه درخواست</strong><p>{resumeLabel}</p></div><b>{mode === 'operational' ? 'نسخه ثابت' : 'نمایشی'}</b></div>
        <div className="application-form-progress"><div><span style={{ width: `${visibleQuestions.length ? Math.round((completedCount / visibleQuestions.length) * 100) : 100}%` }} /></div><p>{visibleQuestions.length ? `${completedCount.toLocaleString('fa-IR')} از ${visibleQuestions.length.toLocaleString('fa-IR')} پاسخ تکمیل شده` : 'این آگهی سؤال اضافه ندارد'}</p></div>
        <form onSubmit={submit} noValidate>
          {visibleQuestions.map((question, index) => {
            const answer = answers[question.id];
            const error = errors[question.id];
            const labelId = `application-question-label-${question.id}`;
            const inputId = `application-question-${question.id}`;
            return <fieldset key={question.id} className={`application-question ${error ? 'has-error' : ''}`} aria-describedby={error ? `${inputId}-error` : undefined}>
              <legend id={labelId}><span>{(index + 1).toLocaleString('fa-IR')}</span><strong>{question.prompt}</strong>{question.required ? <b>اجباری</b> : <small>اختیاری</small>}</legend>
              <p className="application-question-type">{typeLabel(question.type)}</p>
              {question.type === 'short_text' && <input id={inputId} maxLength={200} value={typeof answer?.value === 'string' ? answer.value : ''} onChange={(event) => updateAnswer(question.id, { value: event.target.value })} />}
              {question.type === 'long_text' && <textarea id={inputId} maxLength={2000} rows={4} value={typeof answer?.value === 'string' ? answer.value : ''} onChange={(event) => updateAnswer(question.id, { value: event.target.value })} />}
              {question.type === 'number' && <input id={inputId} type="number" inputMode="decimal" min="0" value={typeof answer?.value === 'number' ? answer.value : ''} onChange={(event) => updateAnswer(question.id, { value: event.target.value === '' ? '' : Number(event.target.value) })} />}
              {question.type === 'boolean' && <select id={inputId} value={answer?.value === true ? 'true' : answer?.value === false ? 'false' : ''} onChange={(event) => updateAnswer(question.id, event.target.value === '' ? {} : { value: event.target.value === 'true' })}><option value="">انتخاب کنید</option><option value="true">بله</option><option value="false">خیر</option></select>}
              {question.type === 'single_choice' && <select id={inputId} value={typeof answer?.value === 'string' ? answer.value : ''} onChange={(event) => updateAnswer(question.id, { value: event.target.value })}><option value="">انتخاب کنید</option>{question.options?.map((option) => <option key={option}>{option}</option>)}</select>}
              {question.type === 'multiple_choice' && <div id={inputId} className="application-choice-grid" tabIndex={-1}>{question.options?.map((option) => { const selected = Array.isArray(answer?.value) && answer.value.includes(option); return <label key={option}><input type="checkbox" checked={selected} onChange={() => { const current = Array.isArray(answer?.value) ? answer.value : []; updateAnswer(question.id, { value: selected ? current.filter((item) => item !== option) : [...current, option] }); }} /><span>{option}</span></label>; })}</div>}
              {question.type === 'date' && <input id={inputId} type="date" value={typeof answer?.value === 'string' ? answer.value : ''} onChange={(event) => updateAnswer(question.id, { value: event.target.value })} />}
              {question.type === 'file' && <label id={inputId} className="application-file-field" tabIndex={-1}><input type="file" accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png" disabled={busy} onChange={(event) => void uploadFile(question, event)} /><span>{uploadingQuestionId === question.id ? 'در حال بررسی و بارگذاری…' : answer?.fileName || 'انتخاب PDF یا تصویر'}</span><b>{answer?.fileId ? '✓ آماده ارسال' : 'حداکثر ۱۰ مگابایت'}</b></label>}
              {error && <p id={`${inputId}-error`} className="application-question-error" role="alert">{error}</p>}
            </fieldset>;
          })}
          <div className="application-consent"><span aria-hidden="true">◉</span><p>با ارسال درخواست، نسخه فعلی رزومه، پروفایل و پاسخ‌های همین لحظه ثابت می‌مانند.</p></div>
          {mode === 'demo' && <p className="application-demo-note">این یک درخواست نمایشی است و هیچ پاسخ یا فایلی ذخیره نمی‌شود.</p>}
          {generalError && <p className="auth-error" role="alert">{generalError}</p>}
          <footer className="application-form-actions"><button type="button" className="secondary-button" onClick={onClose} disabled={busy}>انصراف</button><button type="submit" className="primary-button" disabled={busy}>{submitting ? 'در حال ثبت درخواست…' : uploadingQuestionId ? 'در حال بارگذاری فایل…' : 'تأیید و ارسال درخواست'}</button></footer>
        </form>
      </section>
    </div>
  );
}
