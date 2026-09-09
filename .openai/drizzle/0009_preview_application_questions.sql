WITH preview_questions(id, job_id, prompt, question_type, is_required, position, options_json, condition_json) AS (
  VALUES
    ('icu-q-experience', 'icu', 'آیا سابقه کار در بخش ICU دارید؟', 'boolean', 1, 0, NULL, NULL),
    ('icu-q-years', 'icu', 'چند سال سابقه مستقیم در ICU دارید؟', 'number', 1, 1, NULL, '{"questionId":"icu-q-experience","operator":"equals","value":true}'),
    ('icu-q-shifts', 'icu', 'کدام شیفت‌ها برای شما مناسب است؟', 'multiple_choice', 1, 2, '["صبح","عصر","شب"]', NULL),
    ('icu-q-start', 'icu', 'از چه تاریخی آماده شروع هستید؟', 'date', 0, 3, NULL, NULL),
    ('icu-q-note', 'icu', 'نکته‌ای هست که مرکز پیش از بررسی بداند؟', 'long_text', 0, 4, NULL, NULL),
    ('icu-q-file', 'icu', 'اگر مدرک تکمیلی ICU دارید، پیوست کنید.', 'file', 0, 5, NULL, NULL)
)
INSERT OR IGNORE INTO job_questions
  (id, job_id, prompt, question_type, is_required, position, options_json, condition_json)
SELECT id, job_id, prompt, question_type, is_required, position, options_json, condition_json
FROM preview_questions
WHERE EXISTS (SELECT 1 FROM public_jobs WHERE public_jobs.id = preview_questions.job_id);

PRAGMA optimize;
