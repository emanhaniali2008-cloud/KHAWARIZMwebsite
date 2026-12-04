import { useEffect, useRef, useState, type ChangeEvent, type FormEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  Atom, Award, BookOpen, Bookmark, CheckCircle2, ChevronLeft, CircleHelp, Edit3, Heart, Library,
  MessageSquare, MoreHorizontal, Palette, Pencil, Plus, Send, Sparkles, User,
  Eraser, Highlighter, Lock, Trash2, Type, Volume2, X, type LucideIcon,
} from 'lucide-react';
import { type Session } from '@supabase/supabase-js';
import logo from '../../../attached_assets/IMG-20261125-WA0032_1795724578061.jpg';
import loginBackground from '../../../attached_assets/0_file_0000000005c48211af24b7fffbd27438_1796145686413.png';
import supabase from '@/lib/supabase.js';
import CustomModal from './components/CustomModal';

type ChatMessage = { role: 'assistant' | 'user'; text: string; time: string };
type TutorDocument = { id: string; title: string; extracted_text: string | null };
type ChatSession = { session_id: string; title: string; created_at: string };
type ReelCheckpoint = { question: string; options: string[]; correctAnswer: string };
type ReelScene = { scene: number; main_idea: string; text_on_screen: string; narration: string; mind_map_keywords: string[]; checkpoint: ReelCheckpoint | null };
type QuizQuestion = { question: string; options: string[]; correctAnswer: string; explanation: string };
type MapLesson = {
  id: string;
  title: string;
  documentId?: string;
  lessonIndex?: number;
  studyLanguage?: 'ar' | 'en';
};
type WhiteboardNote = { id: string; text: string; color: 'yellow' | 'green' | 'blue' | 'white'; editing: boolean };
type LessonRouteState = { from?: string; subjectId?: string; document_id?: string; lessonIndex?: number; selectedLanguage?: 'ar' | 'en'; lessonId?: string; lessonTitle?: string; quizScore?: number; initialAssessment?: boolean };
const lessonGenerationPromises = new Map<string, Promise<MapLesson[]>>();
const unreadablePdfTextError = 'تعذر قراءة النص العربي من الملف. يرجى التأكد من أن الملف نصي وليس صورة.';
const getErrorMessage = (error: unknown) =>
  error instanceof Error ? error.message : JSON.stringify(error) || String(error);
let customModalHandler: ((message: string) => void) | null = null;
const pendingCustomModalMessages: string[] = [];
function showCustomModal(message: string) {
  if (customModalHandler) customModalHandler(message);
  else pendingCustomModalMessages.push(message);
}

function assertReadablePdfText(text: string) {
  const looksGarbled = /�/.test(text) ||
    /»\s*WO½U!\s*«/i.test(text) ||
    /\bW(?:\s+W){2,}\s+Ÿ\s+ÿ/i.test(text) ||
    /(?:Ã.|Â.|Ø.|Ù.){2,}/u.test(text);
  if (looksGarbled) throw new Error(unreadablePdfTextError);
}

function readStoredQuizScore(userId: string, subjectId?: string) {
  if (!subjectId) return 0;
  try {
    const score = Number(localStorage.getItem(`learning-quiz-score:${userId}:${subjectId}`));
    return Number.isInteger(score) && score >= 0 && score <= 5 ? score : 0;
  } catch {
    return 0;
  }
}

function storeQuizScore(userId: string, subjectId: string | undefined, score: number) {
  if (!subjectId) return;
  try {
    localStorage.setItem(`learning-quiz-score:${userId}:${subjectId}`, String(score));
  } catch (error) {
    console.error('Quiz score storage error:', error);
  }
}

function parseApiJson(raw: string) {
  const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  return JSON.parse(cleaned) as unknown;
}

async function readApiJson(response: Response) {
  const contentType = response.headers.get('content-type')?.toLowerCase() ?? '';
  if (!contentType.includes('json')) {
    throw new Error('تعذر الاتصال بالخادم. يرجى المحاولة مرة أخرى.');
  }
  const raw = await response.text();
  try {
    return parseApiJson(raw);
  } catch (error) {
    if (!response.ok) throw new Error(raw || `HTTP ${response.status}`);
    throw new Error('استجابة الخادم غير صالحة. يرجى المحاولة مرة أخرى.');
  }
}

async function loadDocumentText(subjectId?: string) {
  if (!supabase || !subjectId) return '';
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError) throw authError;
  if (!authData.user) return '';
  const { data, error } = await supabase
    .from('documents')
    .select('extracted_text')
    .eq('id', subjectId)
    .eq('user_id', authData.user.id)
    .maybeSingle();
  if (error) throw error;
  const text = data?.extracted_text ?? '';
  assertReadablePdfText(text);
  return text;
}

function makeLessonId(subjectId: string, index: number) {
  const source = `${subjectId}:lesson:${index + 1}`;
  const seeds = [2166136261, 2246822519, 3266489917, 668265263];
  const hex = seeds.map((seed) => {
    let hash = seed;
    for (let i = 0; i < source.length; i += 1) hash = Math.imul(hash ^ source.charCodeAt(i), 16777619);
    return (hash >>> 0).toString(16).padStart(8, '0');
  }).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function readCachedLessons(subjectId: string): MapLesson[] | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(`learning-lessons:${subjectId}`) ?? 'null');
    return Array.isArray(value) && value.every((lesson) =>
      typeof lesson?.id === 'string' && typeof lesson?.title === 'string'
    ) ? value as MapLesson[] : null;
  } catch {
    return null;
  }
}

function requestMapLessons(subjectId: string, text: string, accessToken: string): Promise<MapLesson[]> {
  assertReadablePdfText(text);
  const existing = lessonGenerationPromises.get(subjectId);
  if (existing) return existing;
  const pending = (async () => {
    const response = await fetch('/api/learning/lessons', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ text }),
    });
    const payload = await readApiJson(response) as { lessons?: string[]; error?: string };
    if (!response.ok) throw new Error(payload.error || 'تعذر إعداد الدروس.');
    if (!Array.isArray(payload.lessons) || !payload.lessons.length) {
      throw new Error('لم يتم العثور على دروس في هذا المنهج.');
    }
    return payload.lessons
      .map((title, index) => ({ id: makeLessonId(subjectId, index), title: title.trim() }))
      .filter((lesson) => lesson.title.length > 0);
  })();
  lessonGenerationPromises.set(subjectId, pending);
  void pending.then((lessons) => {
    try {
      localStorage.setItem(`learning-lessons:${subjectId}`, JSON.stringify(lessons));
    } catch (error) {
      console.error('Lesson cache error:', error);
    }
    if (lessonGenerationPromises.get(subjectId) === pending) lessonGenerationPromises.delete(subjectId);
  }, () => {
    if (lessonGenerationPromises.get(subjectId) === pending) lessonGenerationPromises.delete(subjectId);
  });
  return pending;
}

const navigation: { label: string; route: string; icon: LucideIcon; key: string }[] = [
  { label: 'المكتبة', route: '/', icon: Library, key: 'library' },
  { label: 'السبورة', route: '/whiteboard', icon: Edit3, key: 'whiteboard' },
  { label: 'المساعد', route: '/tutor', icon: MessageSquare, key: 'tutor' },
  { label: 'ملفي', route: '/profile', icon: User, key: 'profile' },
];

function Brand() {
  return <div className="brand">
    <img src={logo} alt="شعار خوارزم" className="brand-mark" />
    <div><div className="brand-name">خوارزم</div><div className="brand-sub">نتعلّم وننمو</div></div>
  </div>;
}

function BottomNav() {
  const location = useLocation();
  const routeState = location.state as LessonRouteState | null;
  const pathSubjectId = location.pathname.match(/^\/map\/([^/]+)/)?.[1];
  let savedSubjectId: string | null = null;
  try {
    savedSubjectId = sessionStorage.getItem('learning-selected-document-id');
  } catch {}
  const selectedSubjectId = pathSubjectId ?? routeState?.subjectId ?? savedSubjectId;
  const active = location.pathname === '/' || location.pathname.startsWith('/map/')
    ? 'library'
    : location.pathname.slice(1);
  return <nav className="bottom-nav" aria-label="التنقل الرئيسي" dir="rtl">
    {navigation.map(({ label, route, icon: Icon, key }) => (
      <Link
        key={key}
        to={route}
        state={key === 'tutor' && selectedSubjectId ? { subjectId: selectedSubjectId } : undefined}
        onClick={() => {
          if (!selectedSubjectId) return;
          try {
            sessionStorage.setItem('learning-selected-document-id', selectedSubjectId);
          } catch {}
        }}
        className={`nav-item ${active === key ? 'active' : ''}`}
        aria-current={active === key ? 'page' : undefined}
      >
        <Icon aria-hidden="true" /><span>{label}</span>
      </Link>
    ))}
  </nav>;
}

function ScreenHeader({ showBell = true }: { showBell?: boolean }) {
  return <header className="topbar" dir="rtl">
    <Brand />
    {showBell && <button className="icon-button" aria-label="الإشعارات"><CircleHelp size={19} /></button>}
  </header>;
}

function LibraryScreen() {
  const fileInput = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState('');
  const [uploadTargetSubjectId, setUploadTargetSubjectId] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [documents, setDocuments] = useState<{ id: string; title: string }[]>([]);
  const [loadingDocuments, setLoadingDocuments] = useState(true);
  const [documentsError, setDocumentsError] = useState('');
  const [studyLanguage, setStudyLanguage] = useState<'ar' | 'en' | ''>('');
  const [savingStudyLanguage, setSavingStudyLanguage] = useState(false);
  const [pendingQuiz, setPendingQuiz] = useState<{
    from: string;
    subjectId: string;
    document_id: string;
    lessonIndex: number;
    lessonId: string;
    lessonTitle: string;
    initialAssessment: true;
  } | null>(null);

  useEffect(() => {
    let active = true;
    const loadDocuments = async () => {
      if (!supabase) throw new Error('Supabase is not configured');
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!authData.user) return;
      const { data, error } = await supabase
        .from('documents')
        .select('id,title,subject_id')
        .eq('user_id', authData.user.id)
        .is('subject_id', null)
        .order('created_at', { ascending: false });
      if (error) throw error;
      if (active) setDocuments(data ?? []);
    };
    loadDocuments().catch((error) => {
      console.error("Supabase Fetch Error:", error);
      const message = error && typeof error === 'object' && 'message' in error
        ? String(error.message || JSON.stringify(error))
        : error instanceof Error ? error.message : String(error);
      if (active) setDocumentsError(`تعذر تحميل المواد: ${message}`);
    }).finally(() => {
      if (active) setLoadingDocuments(false);
    });
    return () => { active = false; };
  }, []);

  const openPdfPicker = async (targetSubjectId?: string) => {
    setUploadTargetSubjectId(targetSubjectId ?? null);
    if (!supabase) {
      showCustomModal('إعدادات تسجيل الدخول غير مكتملة.');
      return;
    }
    try {
      const { data, error } = await supabase.auth.getUser();
      if (error) throw error;
      if (!data.user) {
        showCustomModal('يرجى تسجيل الدخول أولاً.');
        return;
      }
      fileInput.current?.click();
    } catch {
      showCustomModal('تعذر التحقق من الحساب. حاول تسجيل الدخول مجدداً.');
    }
  };

  const uploadPdf = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    const targetSubjectId = uploadTargetSubjectId;
    event.target.value = '';
    if (!files.length) return;
    if (files.some((file) => !/\.pdf$/i.test(file.name))) {
      const message = 'نوع الملف غير مدعوم. يرجى رفع ملفات PDF فقط.';
      setUploadError(message);
      showCustomModal(message);
      return;
    }
    setUploading(true);
    setUploadProgress(`جاري رفع الملف 1 من ${files.length}...`);
    setUploadError('');
    try {
      await fetch('/api/ping').catch((error) => {
        console.warn('API wake-up ping failed:', error);
      });
      if (!supabase) {
        showCustomModal('إعدادات تسجيل الدخول غير مكتملة.');
        return;
      }
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!authData.user) throw new Error('No signed-in user');
      const userId = authData.user.id;

      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw sessionError;
      if (!sessionData.session) throw new Error('يرجى تسجيل الدخول مجدداً.');

      let pendingQuizCreated = false;
      let batchError = '';
      let limitReached = false;
      for (const [index, file] of files.entries()) {
        setUploadProgress(`جاري رفع الملف ${index + 1} من ${files.length}...`);
        if (file.size > 5 * 1024 * 1024) {
          batchError ||= `الملف ${file.name} كبير جداً. الحد الأقصى 5 ميجابايت.`;
          continue;
        }
        const imageRequestId = file.type.startsWith('image/') || /\.(png|jpe?g)$/i.test(file.name)
          ? crypto.randomUUID()
          : null;
        try {
          let extractedText = '';
          let response: Response | undefined;
          for (let retry = 0; retry < 2; retry += 1) {
            const controller = new AbortController();
            const timeout = window.setTimeout(() => controller.abort(), 120_000);
            try {
              response = await fetch('/api/extract-pdf', {
                method: 'POST',
                headers: {
                  'Content-Type': file.type || 'application/octet-stream',
                  Authorization: `Bearer ${sessionData.session.access_token}`,
                  'X-File-Name': encodeURIComponent(file.name),
                  ...(imageRequestId ? { 'X-Image-Request-Id': imageRequestId } : {}),
                },
                body: file,
                signal: controller.signal,
              });
              break;
            } catch (requestError) {
              const retryable = requestError instanceof TypeError ||
                (requestError instanceof DOMException && requestError.name === 'AbortError');
              if (!retryable || retry === 1) throw requestError;
            } finally {
              window.clearTimeout(timeout);
            }
          }
          if (!response) throw new Error('تعذر الاتصال بالخادم. يرجى المحاولة مرة أخرى.');
          const payload = await readApiJson(response) as { text?: string; error?: string; message?: string };
          if (!response.ok) throw new Error(payload.error || payload.message || 'تعذر استخراج النص من الملف.');
          extractedText = payload.text?.trim() ?? '';
          if (!extractedText) throw new Error('No readable text in PDF');
          assertReadablePdfText(extractedText);

          const { data: insertedDocument, error: insertError } = await supabase
            .from('documents')
            .insert({
              id: crypto.randomUUID(),
              user_id: userId,
              subject_id: targetSubjectId,
              title: file.name,
              extracted_text: extractedText,
              created_at: new Date().toISOString(),
            })
            .select('id')
            .single();
          if (insertError) throw insertError;
          if (!targetSubjectId) {
            setDocuments((current) => [
              { id: insertedDocument.id, title: file.name },
              ...current.filter((document) => document.id !== insertedDocument.id),
            ]);
          }
          if (!pendingQuizCreated) {
            setStudyLanguage('');
            setPendingQuiz({
              from: `/map/${targetSubjectId ?? insertedDocument.id}`,
              subjectId: insertedDocument.id,
              document_id: insertedDocument.id,
              lessonIndex: 0,
              lessonId: makeLessonId(insertedDocument.id, 0),
              lessonTitle: file.name,
              initialAssessment: true,
            });
            setUploadTargetSubjectId(null);
            pendingQuizCreated = true;
          }
        } catch (error) {
          console.error(`Upload failed for ${file.name}:`, error);
          const message = getErrorMessage(error);
          if (message.includes('limit_reached')) {
            showCustomModal('لقد وصلت للحد الأقصى لرفع الملفات اليوم (3 ملفات).');
            limitReached = true;
            break;
          }
          batchError ||= message === 'Failed to fetch'
            ? `تعذر رفع ${file.name}. يرجى المحاولة مرة أخرى.`
            : `${file.name}: ${message}`;
        }
      }
      if (batchError && !limitReached) {
        showCustomModal(batchError);
        setUploadError(batchError);
      }
    } catch (error) {
      console.error('Upload Error:', error);
      const message = getErrorMessage(error);
      const visibleError = message.includes('limit_reached')
        ? 'لقد وصلت للحد الأقصى لرفع الملفات اليوم (3 ملفات).'
        : message.includes('الخادم مشغول حالياً')
          ? 'الخادم مشغول حالياً، يرجى المحاولة بعد قليل.'
          : message === unreadablePdfTextError
            ? unreadablePdfTextError
            : message && message !== 'Failed to fetch'
              ? message
              : 'تعذر رفع الملف. قد يكون الملف كبيراً جداً أو الخادم مشغولاً. يرجى المحاولة مرة أخرى.';
      showCustomModal(visibleError);
      if (!message.includes('limit_reached')) setUploadError(visibleError);
    } finally {
      setUploadProgress('');
      setUploading(false);
    }
  };

  const continueToQuiz = async () => {
    if (!pendingQuiz || !studyLanguage) return;
    if (!supabase) {
      showCustomModal('إعدادات الاتصال غير مكتملة.');
      return;
    }
    setSavingStudyLanguage(true);
    try {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!authData.user) throw new Error('يرجى تسجيل الدخول مجدداً.');
      const { error: updateError } = await supabase
        .from('documents')
        .update({ study_language: studyLanguage })
        .eq('id', pendingQuiz.subjectId)
        .eq('user_id', authData.user.id)
        .select('id')
        .single();
      if (updateError) throw updateError;
      navigate('/quiz', { state: { ...pendingQuiz, selectedLanguage: studyLanguage } });
      setPendingQuiz(null);
    } catch (error) {
      console.error('Study language save error:', error);
      showCustomModal(`تعذر حفظ لغة الدراسة: ${getErrorMessage(error)}`);
    } finally {
      setSavingStudyLanguage(false);
    }
  };

  const deleteDocument = async (document: { id: string; title: string }) => {
    if (!window.confirm('هل أنت متأكد من حذف هذه المادة؟')) return;
    if (!supabase) {
      showCustomModal('إعدادات الاتصال غير مكتملة.');
      return;
    }
    setDeletingId(document.id);
    try {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!authData.user) throw new Error('يرجى تسجيل الدخول مجدداً.');
      const { data: deletedDocument, error } = await supabase
        .from('documents')
        .delete()
        .eq('id', document.id)
        .eq('user_id', authData.user.id)
        .select('id')
        .maybeSingle();
      if (error) throw error;
      if (!deletedDocument) throw new Error('لم يتم العثور على المادة.');
      setDocuments((current) => current.filter((item) => item.id !== document.id));
    } catch (error) {
      console.error('Delete material error:', error);
      showCustomModal(`تعذر حذف المادة: ${getErrorMessage(error)}`);
    } finally {
      setDeletingId(null);
    }
  };

  const renameDocument = async (document: { id: string; title: string }) => {
    const enteredName = window.prompt('أدخل الاسم الجديد للمادة:', document.title);
    const newName = enteredName?.trim();
    if (!newName || newName === document.title) return;
    try {
      if (!supabase) throw new Error('إعدادات الاتصال غير مكتملة.');
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!authData.user) throw new Error('يرجى تسجيل الدخول مجدداً.');
      const { data: updatedDocument, error } = await supabase.from('documents')
        .update({ title: newName })
        .eq('id', document.id)
        .eq('user_id', authData.user.id)
        .select('id')
        .maybeSingle();
      if (error) throw error;
      if (!updatedDocument) throw new Error('لم يتم العثور على المادة.');
      setDocuments((current) => current.map((item) =>
        item.id === document.id ? { ...item, title: newName } : item
      ));
    } catch (error) {
      console.error('Rename material error:', error);
      showCustomModal(`تعذر تعديل اسم المادة: ${getErrorMessage(error)}`);
    }
  };

  return <main className="screen" dir="rtl">
    <ScreenHeader />
    <div className="page-wrap library-page">
      <div className="eyebrow">مساحة تعلّمك</div>
      <h1 className="page-title">مرحباً بك في خوارزم</h1>
      <p className="welcome-copy">اختر مادة وابدأ رحلة تعلّم جديدة.</p>
      <input ref={fileInput} className="hidden-file-input" type="file" accept=".pdf,application/pdf" multiple onChange={uploadPdf} />
      <section className={`subject-grid ${!loadingDocuments && documents.length === 0 ? 'empty' : ''}`} aria-label="المواد الدراسية">
        {loadingDocuments && <p className="library-status">جارٍ تحميل المواد...</p>}
        {documentsError && <p className="library-status error">{documentsError}</p>}
        {documents.map((document) => (
          <div className="subject-card-wrap" key={document.id}>
            <Link className="subject-card subject-card-link" to={`/map/${document.id}`}>
              <span className="subject-icon"><BookOpen size={23} /></span>
              <span className="subject-card-copy"><strong>{document.title}</strong><small>منهج PDF</small></span>
              <ChevronLeft size={18} className="subject-arrow" />
            </Link>
            <div className="subject-actions">
              <button className="subject-edit subject-add-source" type="button" aria-label={`إضافة ملف إلى ${document.title}`} disabled={uploading} onClick={() => void openPdfPicker(document.id)}>
                <Plus size={14} strokeWidth={2} className="text-[#173F35]" />
              </button>
              <button className="subject-edit" type="button" aria-label="تعديل اسم المادة" onClick={() => void renameDocument(document)}>
                <Pencil size={14} strokeWidth={2} className="text-[#173F35]" />
              </button>
              <button
                className="subject-delete"
                type="button"
                aria-label={`حذف ${document.title}`}
                disabled={deletingId === document.id}
                onClick={() => deleteDocument(document)}
              ><Trash2 size={14} strokeWidth={2} className="text-[#173F35]" /></button>
            </div>
          </div>
        ))}
        <button className="subject-card add-subject-card" onClick={() => void openPdfPicker()} disabled={uploading}>
          <span className="subject-icon"><Plus size={22} /></span>
          <span className="subject-card-copy"><strong>{uploading ? 'جارٍ رفع الملف...' : 'إضافة مادة جديدة'}</strong><small>أضف منهجاً إلى مكتبتك</small></span>
        </button>
      </section>
      {uploadError && <p className="library-status error" role="alert">{uploadError}</p>}
      <p className="text-red-500 text-xs">ملاحظات: الملفات المدعومة: PDF فقط (نصي أو ممسوح ضوئياً). الحجم الأقصى 5 ميجابايت.</p>
      <p className="text-xs text-gray-500 text-center mt-4">ملاحظة: هذه نسخة تجريبية. هناك خلل في الصوت حالياً، ولم نتمكن من توليد فيديو حقيقي، ولكن تمت محاكاة الريلز باستخدام الصور والنصوص.</p>
      <p className="text-xs text-gray-500 text-center mt-4">ملاحظة: إذا تعذّر إنشاء الاختبار، يرجى إعادة المحاولة. إذا استمرت المشكلة، فقد يكون السبب عدم توافق صيغة الملف أو نوعه. يُرجى التأكد من أن الملف يستوفي شروط رفع الملفات المذكورة أعلاه، أو تجربة رفع ملف آخر متوافق.</p>
    </div>
    {pendingQuiz && <div className="fixed inset-0 z-[100] grid place-items-center bg-black/40 p-5" role="presentation">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="study-language-title"
        style={{ width: 'min(100%, 380px)', borderRadius: 24, padding: 28, background: '#D6A84F', color: '#183D32', boxShadow: '0 24px 70px rgba(16,39,28,.28)' }}
      >
        <h2 id="study-language-title" style={{ margin: '0 0 20px', textAlign: 'center', fontSize: 23, fontWeight: 800, lineHeight: 1.5 }}>
          اختر اللغة المناسبة لدراسة هذا الملف
        </h2>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 18 }}>
          {([{ value: 'ar', label: 'عربي' }, { value: 'en', label: 'إنجليزي' }] as const).map((option) => (
            <label
              key={option.value}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                minHeight: 52,
                borderRadius: 14,
                border: `2px solid ${studyLanguage === option.value ? '#183D32' : 'rgba(24,61,50,.25)'}`,
                background: '#F5F1E7',
                color: '#183D32',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <input
                type="radio"
                name="study-language"
                value={option.value}
                checked={studyLanguage === option.value}
                onChange={() => setStudyLanguage(option.value)}
              />
              {option.label}
            </label>
          ))}
        </div>
        <p style={{ margin: '0 0 20px', textAlign: 'center', fontSize: 14, fontWeight: 600, lineHeight: 1.7, color: '#183D32' }}>
          أجب على الاختبار، وتأكد أن الريلز تتولد بناءً على مستواك! 🚀
        </p>
        <button
          type="button"
          disabled={!studyLanguage || savingStudyLanguage}
          onClick={() => void continueToQuiz()}
          style={{
            width: '100%',
            border: 0,
            borderRadius: 14,
            padding: '13px 16px',
            background: '#183D32',
            color: '#F5F1E7',
            fontSize: 14,
            fontWeight: 700,
            opacity: studyLanguage && !savingStudyLanguage ? 1 : 0.5,
            cursor: studyLanguage && !savingStudyLanguage ? 'pointer' : 'not-allowed',
          }}
        >{savingStudyLanguage ? 'جارٍ الحفظ...' : 'متابعة'}</button>
      </section>
    </div>}
    <BottomNav />
    {uploading && <div className="fixed inset-0 z-[200] grid place-items-center bg-black/45 p-5" role="status" aria-live="polite">
      <div className="flex flex-col items-center gap-4 rounded-2xl bg-[#F5F1E7] px-7 py-6 text-center text-[#183D32] shadow-xl">
        <span className="h-10 w-10 animate-spin rounded-full border-4 border-[#D6A84F] border-t-transparent" aria-hidden="true" />
        <p className="m-0 text-sm font-semibold">{uploadProgress || 'جاري رفع الملف وتحليل المحتوى... يرجى الانتظار (قد يستغرق دقيقة)'}</p>
      </div>
    </div>}
  </main>;
}

function MapScreen() {
  const { subjectId } = useParams();
  const [subjectTitle, setSubjectTitle] = useState('');
  const [lessons, setLessons] = useState<MapLesson[]>([]);
  const [lessonsLoading, setLessonsLoading] = useState(true);
  const [lessonsError, setLessonsError] = useState('');
  const [completedLessons, setCompletedLessons] = useState<string[]>([]);
  const [attempt, setAttempt] = useState(0);
  const navigate = useNavigate();
  const location = useLocation();
  const routeState = location.state as LessonRouteState | null;
  useEffect(() => {
    let active = true;
    const loadSubject = async () => {
      setLessonsLoading(true);
      setLessonsError('');
      setLessons([]);
      setCompletedLessons([]);
      if (!supabase || !subjectId) {
        setLessonsLoading(false);
        return;
      }
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!authData.user) {
        setLessonsLoading(false);
        return;
      }
      const [subjectResult, childDocumentsResult, progressResult] = await Promise.all([
        supabase
          .from('documents')
          .select('id,title,extracted_text,study_language')
          .eq('id', subjectId)
          .eq('user_id', authData.user.id)
          .maybeSingle(),
        supabase
          .from('documents')
          .select('id,title,extracted_text,study_language')
          .eq('subject_id', subjectId)
          .eq('user_id', authData.user.id)
          .order('created_at', { ascending: true }),
        supabase
          .from('user_progress')
          .select('lesson_id')
          .eq('user_id', authData.user.id)
          .eq('status', 'completed'),
      ]);
      if (subjectResult.error) throw subjectResult.error;
      if (childDocumentsResult.error) throw childDocumentsResult.error;
      const text = subjectResult.data?.extracted_text ?? '';
      const sourceDocuments = [
        ...(subjectResult.data ? [subjectResult.data] : []),
        ...(childDocumentsResult.data ?? []),
      ];
      if (active) {
        setSubjectTitle(subjectResult.data?.title ?? '');
      }
      if (progressResult.error) {
        console.error(progressResult.error);
      } else if (active) {
        setCompletedLessons((progressResult.data ?? []).map((row) => row.lesson_id));
      }
      if (sourceDocuments.some((document) => document.extracted_text?.trim())) {
        const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
        if (sessionError) throw sessionError;
        if (!sessionData.session) throw new Error('يرجى تسجيل الدخول مجدداً.');
        const lessonsBySource = await Promise.all(sourceDocuments.map(async (document) => {
          let sourceLessons = readCachedLessons(document.id);
          if (!sourceLessons && document.extracted_text?.trim()) {
            sourceLessons = await requestMapLessons(
              document.id,
              document.extracted_text,
              sessionData.session.access_token,
            );
          }
          const studyLanguage = document.study_language === 'ar' || document.study_language === 'en'
            ? document.study_language
            : undefined;
          return (sourceLessons ?? []).map((lesson, lessonIndex) => ({
            ...lesson,
            documentId: document.id,
            lessonIndex,
            studyLanguage,
          }));
        }));
        if (active) setLessons(lessonsBySource.flat());
      }
      if (active) setLessonsLoading(false);
    };
    loadSubject().catch((error) => {
      console.error('Lesson map load error:', error);
      if (active) {
        const message = getErrorMessage(error);
        setLessonsError(message === unreadablePdfTextError ? unreadablePdfTextError : `تعذر تحميل الدروس: ${message}`);
        setLessonsLoading(false);
      }
    });
    return () => { active = false; };
  }, [subjectId, attempt]);

  const saveLessons = (next: MapLesson[], sourceToKeepEmpty?: string) => {
    setLessons(next);
    if (!subjectId) return;
    try {
      const grouped = new Map<string, { id: string; title: string }[]>();
      for (const lesson of next) {
        const sourceId = lesson.documentId ?? subjectId;
        const sourceLessons = grouped.get(sourceId) ?? [];
        sourceLessons.push({ id: lesson.id, title: lesson.title });
        grouped.set(sourceId, sourceLessons);
      }
      const sourceIds = new Set<string>(grouped.keys());
      sourceIds.add(subjectId);
      if (sourceToKeepEmpty) sourceIds.add(sourceToKeepEmpty);
      for (const sourceId of sourceIds) {
        localStorage.setItem(`learning-lessons:${sourceId}`, JSON.stringify(grouped.get(sourceId) ?? []));
      }
    } catch (error) {
      console.error('Lesson cache save error:', error);
    }
  };

  const editLesson = (lesson: MapLesson) => {
    const title = window.prompt('اكتب اسم الدرس', lesson.title)?.trim();
    if (!title) return;
    saveLessons(lessons.map((item) => item.id === lesson.id ? { ...item, title } : item));
  };

  const deleteLesson = async (lesson: MapLesson) => {
    if (!window.confirm('هل أنت متأكد من حذف هذا الدرس؟')) return;
    if (!supabase || !subjectId) {
      showCustomModal('إعدادات الاتصال غير مكتملة.');
      return;
    }
    const sourceId = lesson.documentId ?? subjectId;
    try {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!authData.user) throw new Error('يرجى تسجيل الدخول مجدداً.');
      const { error } = await supabase
        .from('user_progress')
        .delete()
        .eq('user_id', authData.user.id)
        .eq('lesson_id', lesson.id);
      if (error) throw error;
      saveLessons(lessons.filter((item) => item.id !== lesson.id), sourceId);
      setCompletedLessons((current) => current.filter((id) => id !== lesson.id));
    } catch (error) {
      console.error('Lesson delete error:', error);
      showCustomModal(`تعذر حذف الدرس: ${getErrorMessage(error)}`);
    }
  };

  const cardHeight = Math.max(476, 220 + lessons.length * 96);
  const completedLessonCount = lessons.filter((lesson) => completedLessons.includes(lesson.id)).length;
  const progressPercentage = lessons.length
    ? Math.round((completedLessonCount / lessons.length) * 100)
    : 0;
  const lessonTop = (index: number) => lessons.length > 0
    ? 88 - index * (76 / lessons.length)
    : 50;
  const labelPosition = (top: number, left: number) => ({
    top: `${top}%`,
    transform: 'translateY(-50%)',
    ...(left < 50
      ? { left: `calc(${left}% + 68px)` }
      : { right: `calc(${100 - left}% + 10px)` }),
  });

  return <main className="screen" dir="rtl">
    <ScreenHeader />
    <div className="page-wrap">
      <div className="welcome-row">
        <div><div className="eyebrow">مكتبتك التعليمية</div><h1 className="page-title">مسار {subjectTitle || 'المادة'}</h1><p className="welcome-copy">تابع دروسك خطوة بخطوة.</p></div>
      </div>
      <section className="journey-card" style={{ minHeight: `${cardHeight}px` }} aria-label={`مسار مادة ${subjectTitle || 'المادة'}`}>
        <div className="journey-head">
          <div><strong>رحلتي التعليمية</strong><span>المسار الأول · {subjectTitle || 'المادة'}</span></div>
          <div className="progress-ring" aria-label={`${progressPercentage}٪ مكتمل`}>
            <b>{new Intl.NumberFormat('ar').format(progressPercentage)}٪</b>
          </div>
        </div>
        <div className="map-landscape">
          <i className="island-leaf leaf-one" /><i className="island-leaf leaf-two" />
          <svg className="map-path" viewBox="0 0 360 400" preserveAspectRatio="none" aria-hidden="true">
            <path className="path-edge" d="M92 340 C80 292 198 302 238 257 C280 209 139 208 114 166 C87 120 215 121 235 84 C251 54 178 34 126 16" />
            <path d="M92 340 C80 292 198 302 238 257 C280 209 139 208 114 166 C87 120 215 121 235 84 C251 54 178 34 126 16" />
          </svg>
          {lessonsLoading && <p className="map-load-message">جارٍ إعداد دروس المنهج...</p>}
          {lessonsError && <div className="map-load-message">
            <p>{lessonsError}</p>
            <button type="button" onClick={() => setAttempt((value) => value + 1)}>إعادة المحاولة</button>
          </div>}
          {!lessonsLoading && !lessonsError && lessons.map((lesson, index) => {
            const top = lessonTop(index);
            const left = index % 2 === 0 ? 18 : 62;
            const completed = completedLessons.includes(lesson.id);
            const locked = index > 0 && !completedLessons.includes(lessons[index - 1].id);
            return <div key={lesson.id}>
              <button
                className={`map-node dynamic-node ${completed ? 'done' : 'current'} ${locked ? 'opacity-50 cursor-not-allowed' : ''}`}
                style={{ top: `${top}%`, left: `${left}%`, transform: 'translateY(-50%)', opacity: locked ? 0.5 : undefined }}
                disabled={locked}
                onClick={() => {
                  if (locked) return;
                  navigate('/reels', { state: {
                    from: location.pathname,
                    subjectId: lesson.documentId ?? subjectId,
                    document_id: lesson.documentId ?? subjectId,
                    lessonIndex: lesson.lessonIndex ?? index,
                    selectedLanguage: lesson.studyLanguage ?? routeState?.selectedLanguage ?? 'ar',
                    lessonId: lesson.id,
                    lessonTitle: lesson.title,
                  } });
                }}
                aria-label={locked ? `الدرس مقفل: ${lesson.title}` : `فتح ${lesson.title}`}
              >
                {locked ? <Lock /> : completed ? <CheckCircle2 /> : <BookOpen />}
              </button>
              <div className="node-label dynamic-node-label" style={labelPosition(top, left)}>
                <span><span className="lesson-label-title">{lesson.title}</span><small>درس تعليمي</small></span>
                <button className="map-lesson-edit" type="button" aria-label={`تعديل ${lesson.title}`} onClick={() => editLesson(lesson)}><Pencil size={12} /></button>
                <button className="map-lesson-delete" type="button" aria-label={`حذف ${lesson.title}`} onClick={() => void deleteLesson(lesson)}><Trash2 size={12} /></button>
              </div>
            </div>;
          })}
        </div>
      </section>
    </div>
    <BottomNav />
  </main>;
}

function ReelsScreen() {
  const [liked, setLiked] = useState(false);
  const [saved, setSaved] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [scenes, setScenes] = useState<ReelScene[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [activeScene, setActiveScene] = useState(0);
  const [progress, setProgress] = useState(0);
  const [selectedMindMapKeyword, setSelectedMindMapKeyword] = useState<number | null>(null);
  const [checkpointPassed, setCheckpointPassed] = useState(false);
  const [answerError, setAnswerError] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const voicesRef = useRef<SpeechSynthesisVoice[]>([]);
  const playbackLoadingRef = useRef(false);
  const speechRequestRef = useRef(0);
  const elapsedRef = useRef(0);
  const navigate = useNavigate();
  const location = useLocation();
  const routeState = location.state as LessonRouteState | null;
  const returnTo = routeState?.from ?? '/';
  const checkpoint = scenes[activeScene]?.checkpoint ?? null;
  const checkpointLocked = Boolean(checkpoint && !checkpointPassed);

  useEffect(() => {
    void fetch('/api/ping').catch(() => {});
  }, []);

  useEffect(() => {
    if (!('speechSynthesis' in window)) return;
    const speech = window.speechSynthesis;
    const previousHandler = speech.onvoiceschanged;
    const updateVoices = (event: Event) => {
      voicesRef.current = speech.getVoices();
      previousHandler?.call(speech, event);
    };
    speech.onvoiceschanged = updateVoices;
    voicesRef.current = speech.getVoices();
    return () => {
      if (speech.onvoiceschanged === updateVoices) speech.onvoiceschanged = previousHandler;
    };
  }, []);

  useEffect(() => {
    if (!('speechSynthesis' in window)) return;
    utteranceRef.current = null;
    elapsedRef.current = 0;
    setSelectedMindMapKeyword(null);
    setPlaying(false);
    setProgress(0);
    return () => {
      speechRequestRef.current += 1;
      window.speechSynthesis.cancel();
    };
  }, [activeScene]);

  useEffect(() => {
    let active = true;
    const generate = async () => {
      const text = (await loadDocumentText(routeState?.subjectId)).trim();
      if (!text) {
        showCustomModal('الرجاء رفع مادة أولاً');
        navigate(returnTo, { replace: true });
        return;
      }
      if (!supabase) throw new Error('إعدادات الاتصال غير مكتملة.');
      const { data, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw sessionError;
      if (!data.session) throw new Error('يرجى تسجيل الدخول مجدداً.');
      const quizScore = routeState?.quizScore ?? readStoredQuizScore(
        data.session.user.id,
        routeState?.subjectId,
      );
      const requestBody = JSON.stringify({
        text,
        quiz_score: quizScore,
        document_id: routeState?.document_id ?? routeState?.subjectId,
        lessonIndex: routeState?.lessonIndex ?? 0,
      });
      let response: Response | undefined;
      for (let retry = 0; retry < 2; retry += 1) {
        const controller = new AbortController();
        const timeout = window.setTimeout(() => controller.abort(), 60_000);
        try {
          response = await fetch('/api/learning/reels', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${data.session.access_token}`,
            },
            body: requestBody,
            signal: controller.signal,
          });
          break;
        } catch (requestError) {
          const canRetry = requestError instanceof TypeError ||
            (requestError instanceof DOMException && requestError.name === 'AbortError');
          if (!canRetry) throw requestError;
          if (retry === 1) {
            throw new Error('الخادم كان نائماً وواجه صعوبة في الاستيقاظ. يرجى المحاولة مرة أخرى.');
          }
        } finally {
          window.clearTimeout(timeout);
        }
      }
      if (!response) throw new Error('الخادم كان نائماً وواجه صعوبة في الاستيقاظ. يرجى المحاولة مرة أخرى.');
      const payload = await readApiJson(response) as { scenes: ReelScene[]; error?: string };
      if (!response.ok) throw new Error(payload.error || 'تعذر إنشاء المقاطع.');
      const result = payload as { scenes: ReelScene[] };
      if (
        result.scenes.length !== 3 ||
        !result.scenes.every((scene) =>
          typeof scene.main_idea === 'string' && scene.main_idea.trim() &&
          Array.isArray(scene.mind_map_keywords) &&
          scene.mind_map_keywords.length >= 3 &&
          scene.mind_map_keywords.length <= 4 &&
          scene.mind_map_keywords.every((keyword) => typeof keyword === 'string' && keyword.trim())
        ) ||
        !result.scenes[1]?.checkpoint
      ) {
        throw new Error('استجابة المقاطع غير مكتملة.');
      }
      if (active) {
        setScenes(result.scenes);
        setLoading(false);
      }
    };
    setLoading(true);
    setError('');
    generate().catch((error) => {
      console.error(error);
      if (active) {
        const message = getErrorMessage(error);
        setError(
          message === unreadablePdfTextError ||
          message === 'الخادم كان نائماً وواجه صعوبة في الاستيقاظ. يرجى المحاولة مرة أخرى.'
            ? message
            : `تعذر إنشاء المقاطع: ${message}`,
        );
        setLoading(false);
      }
    });
    return () => { active = false; };
  }, [attempt, navigate, returnTo, routeState?.subjectId]);

  useEffect(() => {
    if (!scenes.length || loading || !playing || checkpointLocked || activeScene >= scenes.length - 1) return;
    const started = Date.now();
    const elapsedBeforeStart = elapsedRef.current;
    let completed = false;
    const timer = window.setInterval(() => {
      const elapsed = elapsedBeforeStart + Date.now() - started;
      setProgress(Math.min(100, (elapsed / 15000) * 100));
      if (elapsed >= 15000) {
        completed = true;
        window.clearInterval(timer);
        elapsedRef.current = 0;
        setPlaying(false);
        if ('speechSynthesis' in window) {
          speechRequestRef.current += 1;
          window.speechSynthesis.cancel();
        }
        utteranceRef.current = null;
        const nextScene = activeScene + 1;
        containerRef.current?.scrollTo({ top: nextScene * containerRef.current.clientHeight, behavior: 'smooth' });
        setActiveScene(nextScene);
        setCheckpointPassed(false);
      }
    }, 100);
    return () => {
      window.clearInterval(timer);
      if (!completed) elapsedRef.current = Math.min(15000, elapsedBeforeStart + Date.now() - started);
    };
  }, [activeScene, checkpointLocked, loading, playing, scenes]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    container.style.overflowY = checkpointLocked ? 'hidden' : 'auto';
  }, [checkpointLocked]);

  const handleScroll = () => {
    const container = containerRef.current;
    if (!container) return;
    const next = Math.round(container.scrollTop / container.clientHeight);
    if (next > activeScene && scenes[activeScene]?.checkpoint && !checkpointPassed) {
      container.scrollTo({ top: activeScene * container.clientHeight });
      return;
    }
    if (next !== activeScene && scenes[next]) {
      if ('speechSynthesis' in window) {
        speechRequestRef.current += 1;
        window.speechSynthesis.cancel();
      }
      utteranceRef.current = null;
      elapsedRef.current = 0;
      setPlaying(false);
      setActiveScene(next);
      setCheckpointPassed(false);
      setProgress(0);
    }
  };

  const loadVoices = (): Promise<SpeechSynthesisVoice[]> => {
    const speech = window.speechSynthesis;
    const available = speech.getVoices();
    if (available.length) {
      voicesRef.current = available;
      return Promise.resolve(available);
    }
    return new Promise((resolve) => {
      const previousHandler = speech.onvoiceschanged;
      let timeoutId: number | undefined;
      let resolved = false;
      const finish = (voices: SpeechSynthesisVoice[]) => {
        if (resolved) return;
        resolved = true;
        if (timeoutId !== undefined) window.clearTimeout(timeoutId);
        if (speech.onvoiceschanged === handleVoicesChanged) speech.onvoiceschanged = previousHandler;
        voicesRef.current = voices;
        resolve(voices);
      };
      const handleVoicesChanged = (event: Event) => {
        previousHandler?.call(speech, event);
        const voices = speech.getVoices();
        if (voices.length) finish(voices);
      };
      speech.onvoiceschanged = handleVoicesChanged;
      timeoutId = window.setTimeout(() => finish(speech.getVoices()), 2000);
      const latest = speech.getVoices();
      if (latest.length) finish(latest);
    });
  };

  const togglePlayback = async (text: string) => {
    if (playing) {
      if ('speechSynthesis' in window) window.speechSynthesis.pause();
      setPlaying(false);
      return;
    }
    if (utteranceRef.current && 'speechSynthesis' in window) {
      window.speechSynthesis.resume();
      setPlaying(true);
      return;
    }
    if ('speechSynthesis' in window && !playbackLoadingRef.current) {
      playbackLoadingRef.current = true;
      const requestId = ++speechRequestRef.current;
      try {
        const voices = await loadVoices();
        if (requestId !== speechRequestRef.current) return;
        const utterance = new SpeechSynthesisUtterance(text);
        const isArabic = /[\u0600-\u06FF]/.test(text);
        utterance.lang = isArabic ? 'ar-SA' : 'en-US';
        const voice = voices.find((item) =>
          item.lang.toLowerCase().includes(isArabic ? 'ar' : 'en')
        );
        if (voice) utterance.voice = voice;
        utterance.onend = () => {
          if (utteranceRef.current === utterance) {
            utteranceRef.current = null;
            setPlaying(false);
          }
        };
        utterance.onerror = () => {
          if (utteranceRef.current === utterance) {
            utteranceRef.current = null;
            setPlaying(false);
          }
        };
        utteranceRef.current = utterance;
        window.speechSynthesis.speak(utterance);
        setPlaying(true);
      } catch (error) {
        console.error('Reels speech error:', error);
        setPlaying(false);
      } finally {
        playbackLoadingRef.current = false;
      }
    }
  };

  if (loading || error || !scenes.length) return <main className="reels-screen reel-state" dir="rtl">
    <button className="reel-close" aria-label="إغلاق والعودة للمسار" onClick={() => navigate(returnTo)}><X size={20} /></button>
    <div className="reel-state-card">{loading ? 'جاري إيقاظ الخادم وتجهيز الريلز... قد يستغرق هذا بضع ثوانٍ.' : <><p>{error}</p><button className="modal-primary" onClick={() => setAttempt((value) => value + 1)}>إعادة المحاولة</button></>}</div>
  </main>;

  const progressWidth = activeScene === scenes.length - 1 ? 100 : ((activeScene + progress / 100) / scenes.length) * 100;
  return <>
    <div className="reel-top-progress"><span style={{ width: `${progressWidth}%` }} /></div>
    <main className="reels-screen reel-scroll" dir="rtl" ref={containerRef} onScroll={handleScroll}>
      {scenes.map((scene, index) => {
        const keywordPositions = scene.mind_map_keywords.length === 3
          ? [{ x: 50, y: 11 }, { x: 84, y: 78 }, { x: 16, y: 78 }]
          : [{ x: 50, y: 10 }, { x: 85, y: 50 }, { x: 50, y: 90 }, { x: 15, y: 50 }];
        const isLastActiveScene = index === scenes.length - 1 && activeScene === index;
        return <section className="reel-slide" key={scene.scene}>
        <div className="reel-art">
          <div className="flex h-full w-full flex-col items-center justify-end" style={{
            position: 'absolute', inset: 0, zIndex: 1, boxSizing: 'border-box',
            paddingBottom: isLastActiveScene ? 112 : 0,
          }}>
            <div className="flex min-h-0 flex-1 items-center justify-center px-4 pt-12">
              <div className="mind-map-canvas" role="group" aria-label="خريطة ذهنية تفاعلية" style={{
                position: 'relative', zIndex: 1, width: 'min(88vw, 360px, 52vh)', aspectRatio: '1', flex: '0 0 auto',
              }}>
                <svg viewBox="0 0 100 100" aria-hidden="true" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}>
                  {scene.mind_map_keywords.map((keyword, keywordIndex) => {
                    const point = keywordPositions[keywordIndex];
                    const controlX = (50 + point.x) / 2 + (point.x === 50 ? 8 : 0);
                    const controlY = (50 + point.y) / 2;
                    return <path
                      key={`${keyword}-${keywordIndex}`}
                      d={`M 50 50 Q ${controlX} ${controlY} ${point.x} ${point.y}`}
                      fill="none"
                      stroke="#789477"
                      strokeWidth="1.6"
                      strokeDasharray="2.2 2"
                      opacity="0.9"
                    />;
                  })}
                </svg>
                <button
                  type="button"
                  className="animate-pulse transition-transform hover:scale-105"
                  aria-label={playing ? 'إيقاف الصوت' : 'تشغيل الصوت'}
                  onClick={() => togglePlayback(scene.narration)}
                  style={{
                    position: 'absolute', zIndex: 2, top: '50%', left: '50%', transform: 'translate(-50%, -50%)',
                    width: '46%', maxWidth: 176, minHeight: 106, aspectRatio: '1.15 / 1',
                    borderRadius: '30px 25px 34px 22px', border: '2px solid #F5F0E6',
                    background: '#D6A84F', color: '#173F35', boxShadow: '0 12px 30px rgba(23,63,53,.24)',
                    display: 'grid', placeItems: 'center', padding: 8, textAlign: 'center', fontWeight: 700,
                    fontSize: 'clamp(10px, 3vw, 13px)',
                  }}
                >
                  {scene.main_idea}
                </button>
                {scene.mind_map_keywords.map((keyword, keywordIndex) => {
                  const point = keywordPositions[keywordIndex];
                  const selected = selectedMindMapKeyword === keywordIndex;
                  return <button
                    type="button"
                    key={`${keyword}-${keywordIndex}`}
                    className="transition-transform duration-200 hover:scale-110 active:scale-95"
                    aria-pressed={selected}
                    onClick={() => setSelectedMindMapKeyword(selected ? null : keywordIndex)}
                    style={{
                      position: 'absolute', zIndex: 2, top: `${point.y}%`, left: `${point.x}%`,
                      transform: 'translate(-50%, -50%)', width: '31%', minWidth: 76, maxWidth: 116,
                      minHeight: 48, borderRadius: '18px 18px 18px 6px',
                      border: selected ? '2px solid #D6A84F' : '2px solid #789477',
                      background: 'rgba(245,240,230,.97)', color: '#173F35',
                      boxShadow: selected ? '0 10px 24px rgba(214,168,79,.28)' : '0 8px 20px rgba(23,63,53,.2)',
                      display: 'grid', placeItems: 'center', padding: '8px 10px', textAlign: 'center', fontWeight: 700,
                      fontSize: 'clamp(10px, 3vw, 13px)', lineHeight: 1.25, overflowWrap: 'anywhere',
                    }}
                  >
                    {keyword}
                  </button>;
                })}
              </div>
            </div>
            <div className={`reel-content bg-gradient-to-t from-black/80 to-transparent px-6 pt-4 text-center leading-relaxed text-white ${isLastActiveScene ? 'pb-20' : 'pb-6'}`} style={{
              position: 'relative', top: 'auto', right: 'auto', bottom: 'auto', left: 'auto', zIndex: 2,
              width: '100%', maxHeight: '40%', flexShrink: 0, boxSizing: 'border-box', overflowY: 'auto',
              marginTop: 'auto', textAlign: 'center', color: '#F5F0E6',
            }}>
              <span className="reel-tag">{routeState?.lessonTitle || 'لحظة تعلّم'} · المشهد {index + 1}</span>
              <h1>{scene.text_on_screen}</h1><p>{scene.narration}</p>
            </div>
            {isLastActiveScene && <button className="finish-lesson-button" onClick={() => navigate('/quiz', {
              state: { ...(routeState ?? {}), initialAssessment: false },
            })}>إنهاء الدرس وبدء الاختبار</button>}
          </div>
        </div>
        <div className="reel-top"><button className="icon-button" aria-label={playing ? 'إيقاف الصوت' : 'تشغيل الصوت'} data-testid={`button-reel-speech-top-${scene.scene}`} onClick={() => togglePlayback(scene.narration)}><Volume2 size={19} /></button><div className="brand"><img src={logo} alt="" className="brand-mark" /><span className="brand-name">لحظة تعلّم</span></div></div>
        <button className="reel-close" aria-label="إغلاق والعودة للمسار" onClick={() => navigate(returnTo)}><X size={20} /></button>
        <aside className="reel-actions">
          <button className={`reel-action ${liked ? 'selected' : ''}`} onClick={() => setLiked(!liked)} aria-label={liked ? 'إزالة الإعجاب' : 'إعجاب'}><Heart fill={liked ? 'currentColor' : 'none'} /><span>{liked ? '١٫٣ ألف' : '١٫٢ ألف'}</span></button>
          <button className={`reel-action ${saved ? 'selected' : ''}`} onClick={() => setSaved(!saved)} aria-label={saved ? 'إزالة من المحفوظات' : 'حفظ المقطع'}><Bookmark fill={saved ? 'currentColor' : 'none'} /><span>{saved ? 'تم الحفظ' : 'حفظ'}</span></button>
          <button className="reel-action" onClick={() => togglePlayback(scene.narration)} aria-label={playing ? 'إيقاف الصوت' : 'تشغيل الصوت'} data-testid={`button-reel-speech-${scene.scene}`}><Volume2 /><span>{playing ? 'إيقاف' : 'الصوت'}</span></button>
        </aside>
        <div className="reel-progress" aria-label="تقدم المشهد"><span style={{ width: `${index === activeScene ? progress : index < activeScene ? 100 : 0}%` }} /></div>
        {index === activeScene && <p className="text-xs text-gray-300 opacity-70 text-center pb-4 reel-trial-note" style={{ position: 'absolute', right: 12, bottom: 0, left: 12 }}>ملاحظة: هذه نسخة تجريبية. هناك خلل في الصوت حالياً، ولم نتمكن من توليد فيديو حقيقي، ولكن تمت محاكاة الريلز باستخدام الصور والنصوص.</p>}
      </section>;
      })}
      {checkpointLocked && checkpoint && <div className="modal-backdrop checkpoint-backdrop">
        <section className="lesson-modal checkpoint-modal !bg-gradient-to-br !from-[#D6A84F] !to-[#789477]" role="dialog" aria-modal="true" aria-labelledby="checkpoint-title">
          <div className="modal-symbol !bg-[#F5F0E6] !text-[#173F35]"><CircleHelp /></div>
          <h2 id="checkpoint-title" className="!text-[#173F35]">{checkpoint.question}</h2>
          <p className="!text-[#173F35]">أجيبي بشكل صحيح لمتابعة المشاهدة.</p>
          <div className="checkpoint-options">{checkpoint.options.map((option) => <button className="!bg-[#F5F0E6] !text-[#173F35]" key={option} onClick={() => {
            if (option === checkpoint.correctAnswer) {
              setCheckpointPassed(true);
              setAnswerError(false);
            } else setAnswerError(true);
          }}>{option}</button>)}</div>
          {answerError && <p className="checkpoint-error" role="alert">إجابة غير صحيحة، حاولي مرة أخرى.</p>}
        </section>
      </div>}
    </main>
  </>;
}

function QuizScreen() {
  const navigate = useNavigate();
  const location = useLocation();
  const routeState = location.state as LessonRouteState | null;
  const isInitialAssessment = routeState?.initialAssessment === true;
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [submitted, setSubmitted] = useState(false);
  const [score, setScore] = useState(0);
  const quizPath = `${location.pathname}${location.search}${location.hash}`;
  const mapPath = routeState?.subjectId ? `/map/${routeState.subjectId}` : routeState?.from ?? '/';

  useEffect(() => {
    if (submitted) return;
    const warning = 'يجب إكمال اختبار تحديد المستوى أولاً.';
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = warning;
    };
    const handlePopState = () => {
      window.confirm(warning);
      navigate(quizPath, { replace: true, state: location.state });
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('popstate', handlePopState);
    };
  }, [location.state, navigate, quizPath, submitted]);

  useEffect(() => {
    let active = true;
    const generate = async () => {
      const text = (await loadDocumentText(routeState?.document_id ?? routeState?.subjectId)).trim();
      if (!text) {
        showCustomModal('الرجاء رفع مادة أولاً');
        navigate(routeState?.from ?? '/', { replace: true });
        return;
      }
      if (!supabase) throw new Error('إعدادات الاتصال غير مكتملة.');
      const { data, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw sessionError;
      if (!data.session) throw new Error('يرجى تسجيل الدخول مجدداً.');
      const response = await fetch('/api/learning/quiz', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${data.session.access_token}`,
        },
        body: JSON.stringify({
          text,
          selectedLanguage: routeState?.selectedLanguage ?? 'ar',
          lessonIndex: routeState?.lessonIndex ?? 0,
          document_id: routeState?.document_id ?? routeState?.subjectId,
          initialAssessment: isInitialAssessment,
          lessonTitle: routeState?.lessonTitle ?? '',
        }),
      });
      const payload = await readApiJson(response) as { questions: QuizQuestion[]; error?: string };
      if (!response.ok) throw new Error(payload.error || 'تعذر إنشاء الاختبار.');
      const result = payload as { questions: QuizQuestion[] };
      if (result.questions.length !== 5) throw new Error('الاختبار لم يكتمل.');
      if (active) {
        setQuestions(result.questions);
        setLoading(false);
      }
    };
    setLoading(true);
    setError('');
    generate().catch((error) => {
      console.error(error);
      if (active) {
        const networkFailure = error instanceof TypeError ||
          (error instanceof DOMException && error.name === 'AbortError');
        const message = networkFailure
          ? 'تعذر الاتصال بالخادم. يرجى المحاولة مرة أخرى.'
          : getErrorMessage(error);
        setError(message === unreadablePdfTextError ? unreadablePdfTextError : `تعذر إنشاء الاختبار: ${message}`);
        setLoading(false);
      }
    });
    return () => { active = false; };
  }, [attempt, navigate, routeState?.document_id, routeState?.subjectId, routeState?.from, routeState?.selectedLanguage]);

  const submitQuiz = async () => {
    if (Object.keys(answers).length !== questions.length || !routeState?.lessonId) return;
    setBusy(true);
    try {
      const finalScore = questions.reduce(
        (total, question, index) => total + Number(answers[index] === question.correctAnswer),
        0,
      );
      setScore(finalScore);
      if (!supabase) throw new Error('إعدادات الاتصال غير مكتملة.');
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!authData.user) throw new Error('يرجى تسجيل الدخول مجدداً.');
      storeQuizScore(authData.user.id, routeState?.subjectId, finalScore);
      if (isInitialAssessment) {
        navigate(routeState?.from ?? `/map/${routeState?.subjectId ?? ''}`, {
          state: { ...(routeState ?? {}), initialAssessment: false, quizScore: finalScore },
        });
        return;
      }
      if (finalScore < Math.ceil(questions.length * 0.6)) {
        setSubmitted(true);
        return;
      }
      const { data: existing, error: lookupError } = await supabase
        .from('user_progress')
        .select('lesson_id')
        .eq('user_id', authData.user.id)
        .eq('lesson_id', routeState.lessonId)
        .eq('status', 'completed')
        .limit(1);
      if (lookupError) throw lookupError;
      if (!existing?.length) {
        const { error: insertError } = await supabase.from('user_progress').insert({
          user_id: authData.user.id,
          lesson_id: routeState.lessonId,
          status: 'completed',
        });
        if (insertError) throw insertError;
      }
      setSubmitted(true);
    } catch (cause) {
      console.error('Progress save error:', cause);
      showCustomModal(`تعذر حفظ التقدم: ${getErrorMessage(cause)}`);
    } finally {
      setBusy(false);
    }
  };

  return <main className="quiz-screen" dir="rtl">
    <header className="quiz-header">
      <div><span className="eyebrow">اختبار الدرس</span><h1>{routeState?.lessonTitle || 'مراجعة سريعة'}</h1></div>
      <span className="quiz-count">{submitted ? `${score}/5` : `${Object.keys(answers).length}/5`}</span>
    </header>
    {loading ? <p className="quiz-message">جارٍ إعداد الاختبار...</p> : error ? <section className="quiz-message"><p>{error}</p><button className="modal-primary" onClick={() => setAttempt((value) => value + 1)}>إعادة المحاولة</button></section> : <>
      <div className="quiz-scroll">
        {questions.map((question, index) => <section className="quiz-question" key={`${index}-${question.question}`}>
          <div className="quiz-question-number">السؤال {index + 1}</div>
          <h2>{question.question}</h2>
          <div className="quiz-options">{question.options.map((option) => {
            const selected = answers[index] === option;
            const correct = submitted && option === question.correctAnswer;
            const wrong = submitted && selected && !correct;
            return <button
              className={`${selected ? 'selected' : ''} ${correct ? 'correct' : ''} ${wrong ? 'wrong' : ''}`}
              key={option}
              disabled={submitted}
              onClick={() => setAnswers((current) => ({ ...current, [index]: option }))}
            >{option}</button>;
          })}</div>
          {submitted && <p className="quiz-explanation">{question.explanation}</p>}
        </section>)}
        {!submitted && <button
          className="mt-6 mb-20 w-full rounded-xl bg-[#173F35] px-5 py-4 font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"
          disabled={busy || Object.keys(answers).length !== questions.length}
          onClick={submitQuiz}
        >
          {busy ? 'جارٍ حفظ التقدم...' : 'إنهاء الاختبار وإظهار النتيجة'}
        </button>}
      </div>
      {submitted
        ? score < Math.ceil(questions.length * 0.6)
          ? <footer className="quiz-footer pb-24" style={{ paddingBottom: 'calc(6rem + env(safe-area-inset-bottom))' }}>
            <p className="quiz-result-failure !text-[#713C2F]">للأسف، لم تجتز الاختبار.</p>
            <p>نتيجتك: {score}/{questions.length}</p>
            <button
              className="mt-4 mb-20 w-full rounded-xl bg-[#D6A84F] px-5 py-4 font-bold text-[#173F35]"
              style={{ fontFamily: 'Cairo, sans-serif' }}
              onClick={() => navigate('/reels', { state: { ...(routeState ?? {}), quizScore: score } })}
            >أعد الدرس</button>
          </footer>
          : <footer className="quiz-footer pb-24" style={{ paddingBottom: 'calc(6rem + env(safe-area-inset-bottom))' }}>
            <p className="quiz-result-success !text-[#173F35]">تم النجاح! 🎉</p>
            <p>نتيجتك: {score}/{questions.length}</p>
            <button
              className="mt-4 mb-20 w-full rounded-xl bg-[#173F35] px-5 py-4 font-bold text-white"
              style={{ fontFamily: 'Cairo, sans-serif' }}
              onClick={() => navigate(mapPath, { state: { ...(routeState ?? {}), initialAssessment: false, quizScore: score } })}
            >انتقل للدرس الثاني</button>
          </footer>
        : null}
    </>}
  </main>;
}

function TutorScreen() {
  const location = useLocation();
  const routeSubjectId = (location.state as LessonRouteState | null)?.subjectId;
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [documents, setDocuments] = useState<TutorDocument[]>([]);
  const [selectedDocumentId, setSelectedDocumentId] = useState(routeSubjectId ?? '');
  const [chatSessions, setChatSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState('');
  const [activeSessionTitle, setActiveSessionTitle] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [sessionActionId, setSessionActionId] = useState('');
  const [sending, setSending] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [limitReached, setLimitReached] = useState(false);
  const [secondsUntilReset, setSecondsUntilReset] = useState(0);
  const [contextText, setContextText] = useState('');
  const [contextLoading, setContextLoading] = useState(true);
  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => { scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' }); }, [messages]);
  useEffect(() => {
    let active = true;
    const loadTutorData = async () => {
      setHistoryLoading(true);
      setContextLoading(true);
      if (!supabase) {
        setHistoryLoading(false);
        setContextLoading(false);
        return;
      }
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!authData.user) {
        setHistoryLoading(false);
        setContextLoading(false);
        return;
      }
      const [documentsResult, sessionsResult] = await Promise.all([
        supabase.from('documents')
          .select('id,title,extracted_text,created_at')
          .eq('user_id', authData.user.id)
          .order('created_at', { ascending: false }),
        supabase.from('chat_messages')
          .select('session_id,title,created_at')
          .eq('user_id', authData.user.id)
          .order('created_at', { ascending: false }),
      ]);
      if (documentsResult.error) throw documentsResult.error;
      if (sessionsResult.error) throw sessionsResult.error;
      if (!active) return;
      const loadedDocuments = (documentsResult.data ?? []) as TutorDocument[];
      setDocuments(loadedDocuments);
      let preferredDocumentId = routeSubjectId ?? '';
      if (!preferredDocumentId) {
        try { preferredDocumentId = sessionStorage.getItem('learning-selected-document-id') ?? ''; } catch {}
      }
      if (!loadedDocuments.some((document) => document.id === preferredDocumentId)) {
        preferredDocumentId = loadedDocuments[0]?.id ?? '';
      }
      setSelectedDocumentId(preferredDocumentId);
      const selectedText = String(loadedDocuments.find((document) => document.id === preferredDocumentId)?.extracted_text ?? '');
      try { assertReadablePdfText(selectedText); setContextText(selectedText); }
      catch (error) { console.error('Tutor context load error:', error); setContextText(''); }
      try {
        if (preferredDocumentId) sessionStorage.setItem('learning-selected-document-id', preferredDocumentId);
      } catch {}
      const sessions = new Map<string, ChatSession>();
      for (const row of sessionsResult.data ?? []) {
        if (row.session_id && !sessions.has(row.session_id)) {
          sessions.set(row.session_id, {
            session_id: row.session_id,
            title: row.title || 'محادثة جديدة',
            created_at: row.created_at,
          });
        } else if (row.session_id && row.created_at) {
          const session = sessions.get(row.session_id);
          if (session && row.created_at < session.created_at) {
            sessions.set(row.session_id, { ...session, created_at: row.created_at });
          }
        }
      }
      const loadedSessions = [...sessions.values()].sort((a, b) => b.created_at.localeCompare(a.created_at));
      setChatSessions(loadedSessions);
      const latestSession = loadedSessions[0];
      if (latestSession) {
        setActiveSessionId(latestSession.session_id);
        setActiveSessionTitle(latestSession.title);
        const { data: rows, error } = await supabase
          .from('chat_messages')
          .select('role,content,created_at')
          .eq('user_id', authData.user.id)
          .eq('session_id', latestSession.session_id)
          .order('created_at', { ascending: true });
        if (error) throw error;
        if (!active) return;
        setMessages((rows ?? [])
          .filter((row) => row.role === 'user' || row.role === 'assistant')
          .map((row) => ({
            role: row.role as ChatMessage['role'],
            text: String(row.content ?? ''),
            time: row.created_at
              ? new Date(row.created_at).toLocaleTimeString('ar', { hour: 'numeric', minute: '2-digit' })
              : '',
          })));
      } else {
        setActiveSessionId('');
        setActiveSessionTitle('');
        setMessages([]);
      }
    };
    loadTutorData()
      .catch((error) => console.error('Tutor data load error:', error))
      .finally(() => { if (active) { setHistoryLoading(false); setContextLoading(false); } });
    return () => { active = false; };
  }, [routeSubjectId]);
  useEffect(() => {
    if (!limitReached) return;
    const updateCountdown = () => {
      const midnight = new Date();
      midnight.setUTCHours(24, 0, 0, 0);
      const remaining = Math.max(0, Math.ceil((midnight.getTime() - Date.now()) / 1000));
      setSecondsUntilReset(remaining);
      if (remaining === 0) setLimitReached(false);
    };
    updateCountdown();
    const interval = window.setInterval(updateCountdown, 1000);
    return () => window.clearInterval(interval);
  }, [limitReached]);
  const selectDocument = (documentId: string) => {
    const document = documents.find((item) => item.id === documentId);
    setSelectedDocumentId(documentId);
    const text = String(document?.extracted_text ?? '');
    try {
      assertReadablePdfText(text);
      setContextText(text);
    } catch (error) {
      console.error('Tutor context load error:', error);
      setContextText('');
    }
    try { sessionStorage.setItem('learning-selected-document-id', documentId); } catch {}
  };
  const openChatSession = async (session: ChatSession) => {
    if (!supabase || sending) return;
    setHistoryLoading(true);
    try {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!authData.user) throw new Error('يرجى تسجيل الدخول مجدداً.');
      const { data, error } = await supabase.from('chat_messages')
        .select('role,content,created_at')
        .eq('user_id', authData.user.id)
        .eq('session_id', session.session_id)
        .order('created_at', { ascending: true });
      if (error) throw error;
      setActiveSessionId(session.session_id);
      setActiveSessionTitle(session.title);
      setMessages((data ?? [])
        .filter((row) => row.role === 'user' || row.role === 'assistant')
        .map((row) => ({
          role: row.role as ChatMessage['role'],
          text: String(row.content ?? ''),
          time: row.created_at
            ? new Date(row.created_at).toLocaleTimeString('ar', { hour: 'numeric', minute: '2-digit' })
            : '',
        })));
      setHistoryOpen(false);
    } catch (error) {
      console.error('Chat session load error:', error);
    } finally {
      setHistoryLoading(false);
    }
  };
  const startNewChat = () => {
    if (sending) return;
    setMessages([]);
    setActiveSessionId('');
    setActiveSessionTitle('');
    setInput('');
    setHistoryOpen(false);
  };
  const renameChatSession = async (session: ChatSession) => {
    if (sessionActionId) return;
    const nextTitle = window.prompt('أدخل الاسم الجديد للمحادثة:')?.trim();
    if (!nextTitle || nextTitle === session.title) return;
    setSessionActionId(session.session_id);
    try {
      if (!supabase) throw new Error('إعدادات الاتصال غير مكتملة.');
      const { data, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!data.user) throw new Error('يرجى تسجيل الدخول مجدداً.');
      const { data: updatedRows, error } = await supabase.from('chat_messages')
        .update({ title: nextTitle })
        .eq('user_id', data.user.id)
        .eq('session_id', session.session_id)
        .select('session_id')
        .limit(1);
      if (error) throw error;
      if (!updatedRows?.length) throw new Error('لم يتم العثور على المحادثة.');
      setChatSessions((current) => current.map((item) =>
        item.session_id === session.session_id ? { ...item, title: nextTitle } : item
      ));
      if (activeSessionId === session.session_id) setActiveSessionTitle(nextTitle);
    } catch (error) {
      console.error('Chat session rename error:', error);
      showCustomModal('تعذر تعديل اسم المحادثة. حاول مرة أخرى.');
    } finally {
      setSessionActionId('');
    }
  };
  const deleteChatSession = async (session: ChatSession) => {
    if (sessionActionId || !window.confirm('هل أنت متأكد من حذف هذه المحادثة؟')) return;
    const wasActive = activeSessionId === session.session_id;
    setSessionActionId(session.session_id);
    try {
      if (!supabase) throw new Error('إعدادات الاتصال غير مكتملة.');
      const { data, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!data.user) throw new Error('يرجى تسجيل الدخول مجدداً.');
      const { error } = await supabase.from('chat_messages')
        .delete()
        .eq('user_id', data.user.id)
        .eq('session_id', session.session_id);
      if (error) throw error;
      setChatSessions((current) => current.filter((item) => item.session_id !== session.session_id));
      if (wasActive) {
        setActiveSessionId('');
        setActiveSessionTitle('');
        setMessages([]);
      }
    } catch (error) {
      console.error('Chat session delete error:', error);
      showCustomModal('تعذر حذف المحادثة. حاول مرة أخرى.');
    } finally {
      setSessionActionId('');
    }
  };
  const sendMessage = async (text: string) => {
    const clean = text.trim();
    if (!clean || sending || historyLoading || contextLoading || limitReached) return;
    const now = new Date().toLocaleTimeString('ar', { hour: 'numeric', minute: '2-digit' });
    setInput('');
    setSending(true);
    let sessionId = activeSessionId;
    let sessionTitle = activeSessionTitle;
    const isNewSession = !sessionId;
    let userMessageSaved = false;
    if (!sessionId) {
      sessionId = crypto.randomUUID();
      sessionTitle = clean.slice(0, 30);
    }
    try {
      if (!supabase) throw new Error('إعدادات الاتصال غير مكتملة.');
      const { data, error } = await supabase.auth.getSession();
      if (error) throw error;
      if (!data.session) throw new Error('يرجى تسجيل الدخول مجدداً.');
      const { error: userMessageSaveError } = await supabase.from('chat_messages').insert({
        user_id: data.session.user.id,
        role: 'user',
        content: clean,
        session_id: sessionId,
        title: sessionTitle,
      });
      if (userMessageSaveError) throw userMessageSaveError;
      userMessageSaved = true;
      setMessages((current) => [...current, { role: 'user', text: clean, time: now }]);
      if (isNewSession) {
        setActiveSessionId(sessionId);
        setActiveSessionTitle(sessionTitle);
      }
      setChatSessions((current) => [
        { session_id: sessionId, title: sessionTitle, created_at: current.find((item) => item.session_id === sessionId)?.created_at ?? new Date().toISOString() },
        ...current.filter((item) => item.session_id !== sessionId),
      ].sort((a, b) => b.created_at.localeCompare(a.created_at)));
      const response = await fetch('/api/learning/tutor', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${data.session.access_token}`,
        },
        body: JSON.stringify({ message: clean, extracted_text: contextText }),
      });
      const payload = await readApiJson(response) as { reply?: string; error?: string };
      if (response.status === 429 || payload.error === 'limit_reached') {
        setLimitReached(true);
        return;
      }
      if (!response.ok || !payload.reply) throw new Error(payload.error || 'تعذر إنشاء الرد.');
      const reply = payload.reply;
      const { error: saveError } = await supabase.from('chat_messages').insert({
        user_id: data.session.user.id,
        role: 'assistant',
        content: reply,
        session_id: sessionId,
        title: sessionTitle,
      });
      if (saveError) throw saveError;
      setMessages((current) => [...current, { role: 'assistant', text: reply, time: new Date().toLocaleTimeString('ar', { hour: 'numeric', minute: '2-digit' }) }]);
    } catch (error) {
      console.error(error);
      if (!userMessageSaved) {
        setInput(clean);
        showCustomModal(`تعذر حفظ الرسالة: ${getErrorMessage(error)}`);
        return;
      }
      const message = getErrorMessage(error);
      const displayMessage = message === 'يوجد ضغط حالياً على نماذج الذكاء الاصطناعي. يرجى المحاولة مرة أخرى بعد قليل.'
        ? message
        : `تعذر الحصول على رد: ${message}`;
      setMessages((current) => [...current, { role: 'assistant', text: displayMessage, time: now }]);
    } finally {
      setSending(false);
    }
  };
  const submit = (event: FormEvent<HTMLFormElement>) => { event.preventDefault(); sendMessage(input); };
  const countdown = [Math.floor(secondsUntilReset / 3600), Math.floor((secondsUntilReset % 3600) / 60), secondsUntilReset % 60]
    .map((value) => value.toLocaleString('ar', { minimumIntegerDigits: 2, useGrouping: false }))
    .join(':');
  return <main className="tutor-page" dir="rtl">
    <header className="tutor-header">
      <div className="tutor-avatar"><Sparkles size={22} /></div>
      <div style={{ minWidth: 0, flex: 1 }}>
        <h1>المعلّم الذكي</h1>
        <p>رفيقك في رحلة التعلّم</p>
        <select
          aria-label="اختر المادة للمحادثة"
          value={selectedDocumentId}
          onChange={(event) => selectDocument(event.target.value)}
          disabled={contextLoading || documents.length === 0}
          style={{ display: 'block', maxWidth: 170, marginTop: 5, border: '1px solid #e6ddce', borderRadius: 8, background: '#fffdf8', color: '#183d32', padding: '4px 8px', fontSize: 11 }}
        >
          {documents.length === 0
            ? <option value="">لا توجد مواد</option>
            : documents.map((document) => <option value={document.id} key={document.id}>{document.title}</option>)}
        </select>
      </div>
      <span className="online-dot" title="متاح الآن" />
      <button className="icon-button" aria-label="سجل المحادثات" onClick={() => setHistoryOpen(true)}><MoreHorizontal size={20} /></button>
    </header>
    {historyOpen && <div className="fixed inset-0 z-[100] bg-black/40" role="presentation" onClick={() => setHistoryOpen(false)}>
      <aside
        className="absolute right-0 top-0 flex h-full w-80 max-w-[88vw] flex-col bg-[#F5F1E7] p-4 shadow-xl"
        role="dialog"
        aria-modal="true"
        aria-label="سجل المحادثات"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="m-0 text-base font-semibold text-[#183D32]">سجل المحادثات</h2>
          <button className="icon-button" aria-label="إغلاق السجل" onClick={() => setHistoryOpen(false)}><X size={18} /></button>
        </div>
        <button
          className="mb-3 flex items-center justify-center gap-2 rounded-xl bg-[#183D32] px-3 py-3 text-sm font-semibold text-white"
          disabled={sending}
          onClick={startNewChat}
        ><Plus size={17} /> محادثة جديدة</button>
        <div className="flex-1 space-y-2 overflow-y-auto">
          {chatSessions.length === 0
            ? <p className="py-6 text-center text-xs text-[#789477]">لا توجد محادثات سابقة</p>
            : chatSessions.map((session) => <div
              key={session.session_id}
              className={`rounded-xl border px-2 py-2 ${activeSessionId === session.session_id ? 'border-[#789477] bg-white' : 'border-[#e7dece] bg-[#fffdf8]'}`}
            >
              <div className="flex items-center gap-1">
                <button
                  className="min-w-0 flex-1 px-1 py-1 text-right"
                  disabled={historyLoading || sending || Boolean(sessionActionId)}
                  onClick={() => void openChatSession(session)}
                >
                  <span className="block truncate text-sm font-medium text-[#183D32]">{session.title}</span>
                  <span className="mt-1 block text-[10px] text-[#789477]">{new Date(session.created_at).toLocaleDateString('ar')}</span>
                </button>
                <button
                  type="button"
                  className="shrink-0 rounded-lg p-2 text-[#789477]"
                  aria-label={`تعديل ${session.title}`}
                  disabled={historyLoading || sending || Boolean(sessionActionId)}
                  onClick={() => void renameChatSession(session)}
                ><Pencil size={14} /></button>
                <button
                  type="button"
                  className="shrink-0 rounded-lg p-2 text-red-600"
                  aria-label={`حذف ${session.title}`}
                  disabled={historyLoading || sending || Boolean(sessionActionId)}
                  onClick={() => void deleteChatSession(session)}
                ><Trash2 size={14} /></button>
              </div>
            </div>)}
        </div>
      </aside>
    </div>}
    <div className="chat-scroll" ref={scrollRef}>
      <div className="chat-date">اليوم</div>
      {messages.map((message, index) => <div className={`chat-row ${message.role === 'user' ? 'user' : ''}`} key={`${index}-${message.time}`}>
        <div className="chat-mini-avatar">{message.role === 'user' ? 'س' : <Sparkles size={14} />}</div>
        <div className="chat-bubble">{message.text}<span className="chat-time">{message.time}</span></div>
      </div>)}
    </div>
    {limitReached && <div className="chat-limit-message text-xs text-red-700 text-center bg-red-50 rounded-xl px-3 py-2 mx-4 mb-2" role="alert">
      <p>لقد وصلت للحد الأقصى للرسائل اليوم (20 رسالة). يرجى المحاولة غداً.</p>
      <span>الوقت المتبقي: {countdown}</span>
    </div>}
    <div className="quick-prompts">
      {['اشرحها ببساطة', 'أعطني مثالاً', 'اختبرني بسؤال'].map((prompt) => <button key={prompt} disabled={sending || historyLoading || limitReached} onClick={() => void sendMessage(prompt)}>{prompt}</button>)}
    </div>
    <form className="chat-compose" onSubmit={submit}>
      <input value={input} onChange={(event) => setInput(event.target.value)} disabled={sending || historyLoading || limitReached} aria-label="اكتبي سؤالك" placeholder="اكتبي سؤالك هنا..." />
      <button className="send-button" type="submit" disabled={sending || historyLoading || limitReached} aria-label="إرسال السؤال"><Send size={18} /></button>
    </form>
    <BottomNav />
  </main>;
}

function WhiteboardScreen() {
  type StickyNoteColor = '#FFF9C4' | '#FFD1DC' | '#B3E5FC' | '#C8E6C9' | '#E1BEE7';
  type CanvasTextElement = { id: string; text: string; x: number; y: number; color: string };
  type StickyNote = { id: string; drawing: string | null; preview?: string; text: string; textElements?: CanvasTextElement[]; createdAt: number; color: StickyNoteColor };
  const CANVAS_TEXT_FONT_FAMILY = 'Cairo, sans-serif';
  const CANVAS_TEXT_FONT_SIZE = 24;
  const CANVAS_TEXT_FONT_WEIGHT = 400;
  const CANVAS_TEXT_LINE_HEIGHT = 30;
  const CANVAS_TEXT_FONT = `${CANVAS_TEXT_FONT_WEIGHT} ${CANVAS_TEXT_FONT_SIZE}px ${CANVAS_TEXT_FONT_FAMILY}`;
  const notePalette: { color: StickyNoteColor; label: string }[] = [
    { color: '#FFF9C4', label: 'أصفر باستيل' },
    { color: '#FFD1DC', label: 'وردي باستيل' },
    { color: '#B3E5FC', label: 'أزرق باستيل' },
    { color: '#C8E6C9', label: 'أخضر باستيل' },
    { color: '#E1BEE7', label: 'بنفسجي باستيل' },
  ];
  const defaultNoteColor: StickyNoteColor = '#FFF9C4';
  const [notes, setNotes] = useState<StickyNote[]>([]);
  const [viewMode, setViewMode] = useState<'list' | 'canvas'>('list');
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [draftNoteColor, setDraftNoteColor] = useState<StickyNoteColor>(defaultNoteColor);
  const [openPaletteNoteId, setOpenPaletteNoteId] = useState<string | null>(null);
  const [textElements, setTextElements] = useState<CanvasTextElement[]>([]);
  const [drawingColor, setDrawingColor] = useState('#173F35');
  const [tool, setTool] = useState<'pen' | 'eraser' | 'highlighter' | 'text'>('pen');
  const [isCanvasTextInputFocused, setIsCanvasTextInputFocused] = useState(false);
  const [colorPickerTool, setColorPickerTool] = useState<'pen' | 'highlighter' | null>(null);
  const [canvasTextInput, setCanvasTextInput] = useState<{ id: string; x: number; y: number; text: string; color: string } | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textCanvasRef = useRef<HTMLCanvasElement>(null);
  const canvasTextInputRef = useRef<HTMLTextAreaElement>(null);
  const textCommitRef = useRef(false);
  const isDrawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const colorPressTimerRef = useRef<number | null>(null);
  const colorPressTriggeredRef = useRef(false);
  const colorPressToolRef = useRef<'pen' | 'highlighter' | null>(null);
  const getCanvasTextMaxWidth = (canvas = canvasRef.current) => {
    if (!canvas) return 1;
    const ratio = window.devicePixelRatio || 1;
    // Canvas backing width is DPR-scaled; pointer coordinates and text widths use CSS pixels.
    const canvasWidthInCssPixels = canvas.width / ratio;
    return Math.max(1, canvasWidthInCssPixels - 40);
  };
  const isMissingWhiteboardTable = (error: unknown) => {
    if (!error || typeof error !== 'object') return false;
    const details = error as { code?: unknown; message?: unknown; details?: unknown };
    return details.code === '42P01' || details.code === 'PGRST205' ||
      /whiteboard_notes.*(not found|does not exist)|could not find the table/i.test(
        `${String(details.message ?? '')} ${String(details.details ?? '')}`,
      );
  };
  const reportWhiteboardError = (action: string, error: unknown) => {
    if (isMissingWhiteboardTable(error)) {
      console.log('Supabase table whiteboard_notes is missing. Please create it with id, user_id, content, and updated_at columns.');
      return;
    }
    console.error(`Whiteboard ${action} error:`, error);
    showCustomModal(`تعذر ${action}: ${getErrorMessage(error)}`);
  };

  useEffect(() => {
    let active = true;
    const loadWhiteboardNotes = async () => {
      if (!supabase) {
        if (active) setNotes([]);
        return;
      }
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!authData.user) {
        if (active) setNotes([]);
        return;
      }
      const { data, error } = await supabase
        .from('whiteboard_notes')
        .select('id,user_id,content,updated_at')
        .eq('user_id', authData.user.id)
        .order('updated_at', { ascending: false });
      if (error) throw error;
      const restored: StickyNote[] = (data ?? []).flatMap((row) => {
        if (typeof row.id !== 'string') return [];
        let noteContent: Record<string, unknown> = {};
        if (typeof row.content === 'string') {
          try {
            const parsed: unknown = JSON.parse(row.content);
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
              noteContent = parsed as Record<string, unknown>;
            } else {
              noteContent = { text: row.content };
            }
          } catch {
            noteContent = { text: row.content };
          }
        } else if (row.content && typeof row.content === 'object' && !Array.isArray(row.content)) {
          noteContent = row.content as Record<string, unknown>;
        }
        const restoredTextElements = Array.isArray(noteContent.text_elements)
          ? noteContent.text_elements.flatMap((element: unknown) => {
            if (!element || typeof element !== 'object') return [];
            const item = element as Record<string, unknown>;
            if (typeof item.id !== 'string' || typeof item.text !== 'string' ||
              typeof item.x !== 'number' || typeof item.y !== 'number') return [];
            return [{ id: item.id, text: item.text, x: item.x, y: item.y, color: defaultNoteColor }];
          })
          : [];
        const createdAt = typeof row.updated_at === 'string' ? Date.parse(row.updated_at) : Number.NaN;
        return [{
          id: row.id,
          drawing: typeof noteContent.drawing === 'string' ? noteContent.drawing : null,
          preview: typeof noteContent.preview === 'string' ? noteContent.preview : undefined,
          text: typeof noteContent.text === 'string' ? noteContent.text : '',
          textElements: restoredTextElements,
          createdAt: Number.isFinite(createdAt) ? createdAt : Date.now(),
          color: defaultNoteColor,
        }];
      });
      if (active) setNotes(restored);
    };
    loadWhiteboardNotes().catch((error) => reportWhiteboardError('load', error));
    return () => { active = false; };
  }, []);

  const wrapTextLines = (context: CanvasRenderingContext2D, text: string, maxWidth: number) => {
    context.font = CANVAS_TEXT_FONT;
    const isRTL = /[\u0600-\u06FF]/.test(text);
    context.direction = isRTL ? 'rtl' : 'ltr';
    context.textAlign = isRTL ? 'right' : 'left';
    const result: string[] = [];
    text.split('\n').forEach((paragraph) => {
      if (!paragraph) {
        result.push('');
        return;
      }
      let line = '';
      paragraph.split(/\s+/).forEach((word) => {
        const candidate = line ? `${line} ${word}` : word;
        if (line && context.measureText(candidate).width > maxWidth) {
          result.push(line);
          line = word;
        } else {
          line = candidate;
        }
      });
      result.push(line);
    });
    return result;
  };
  const drawTextElements = (
    context: CanvasRenderingContext2D,
    elements: CanvasTextElement[],
    skipId?: string,
  ) => {
    context.globalCompositeOperation = 'source-over';
    context.globalAlpha = 1;
    context.font = CANVAS_TEXT_FONT;
    context.textBaseline = 'top';
    elements.forEach((element) => {
      if (element.id === skipId) return;
      context.fillStyle = element.color;
      const maxWidth = getCanvasTextMaxWidth();
      const isRTL = /[\u0600-\u06FF]/.test(element.text);
      context.direction = isRTL ? 'rtl' : 'ltr';
      context.textAlign = isRTL ? 'right' : 'left';
      wrapTextLines(context, element.text, maxWidth).forEach((line, index) => {
        context.fillText(line, element.x, element.y + index * CANVAS_TEXT_LINE_HEIGHT, maxWidth);
      });
    });
  };

  useEffect(() => {
    if (viewMode !== 'canvas') return;
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    const textCanvas = textCanvasRef.current;
    const textContext = textCanvas?.getContext('2d');
    const ratio = window.devicePixelRatio || 1;
    const bounds = canvas.getBoundingClientRect();
    canvas.width = Math.max(1, Math.round(bounds.width * ratio));
    canvas.height = Math.max(1, Math.round(bounds.height * ratio));
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    if (textCanvas && textContext) {
      textCanvas.width = canvas.width;
      textCanvas.height = canvas.height;
      textContext.setTransform(ratio, 0, 0, ratio, 0, 0);
    }
    const note = notes.find((item) => item.id === editingNoteId);
    const drawLegacyText = () => {
      if (!note?.text || note.drawing) return;
      context.fillStyle = '#173F35';
      context.font = '18px sans-serif';
      context.textAlign = 'right';
      context.textBaseline = 'top';
      context.direction = 'rtl';
      const lines = note.text.split('\n');
      lines.forEach((line, index) => context.fillText(line, bounds.width - 78, 24 + index * 28, bounds.width - 110));
    };
    if (note?.drawing) {
      const image = new Image();
      image.onload = () => context.drawImage(image, 0, 0, bounds.width, bounds.height);
      image.src = note.drawing;
    } else {
      drawLegacyText();
    }
  }, [viewMode, editingNoteId, notes]);

  useEffect(() => {
    if (viewMode !== 'canvas') return;
    const canvas = canvasRef.current;
    const textCanvas = textCanvasRef.current;
    const context = textCanvas?.getContext('2d');
    if (!canvas || !textCanvas || !context) return;
    const ratio = window.devicePixelRatio || 1;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, textCanvas.width / ratio, textCanvas.height / ratio);
    drawTextElements(context, textElements, canvasTextInput?.id);
  }, [viewMode, textElements, canvasTextInput, wrapTextLines]);

  const openNewNote = () => {
    setIsCanvasTextInputFocused(false);
    setEditingNoteId(crypto.randomUUID());
    setDraftNoteColor(defaultNoteColor);
    setTextElements([]);
    setViewMode('canvas');
  };
  const openNote = (id: string) => {
    const note = notes.find((item) => item.id === id);
    setIsCanvasTextInputFocused(false);
    setEditingNoteId(id);
    setDraftNoteColor(note?.color ?? defaultNoteColor);
    setTextElements(note?.textElements ?? []);
    setViewMode('canvas');
  };
  const returnToList = () => {
    setIsCanvasTextInputFocused(false);
    setViewMode('list');
    setEditingNoteId(null);
    isDrawingRef.current = false;
    lastPointRef.current = null;
  };
  const saveNote = async () => {
    const canvas = canvasRef.current;
    if (!canvas || !editingNoteId) return;
    try {
      const drawing = canvas.toDataURL('image/png');
      const previewCanvas = document.createElement('canvas');
      previewCanvas.width = canvas.width;
      previewCanvas.height = canvas.height;
      const previewContext = previewCanvas.getContext('2d');
      previewContext?.drawImage(canvas, 0, 0);
      if (previewContext) {
        const ratio = window.devicePixelRatio || 1;
        previewContext.setTransform(ratio, 0, 0, ratio, 0, 0);
        drawTextElements(previewContext, textElements);
      }
      const preview = previewContext ? previewCanvas.toDataURL('image/png') : drawing;
      const current = notes.find((note) => note.id === editingNoteId);
      if (!supabase) throw new Error('إعدادات الاتصال غير مكتملة.');
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!authData.user) throw new Error('يرجى تسجيل الدخول مجدداً.');
      const createdAt = current?.createdAt ?? Date.now();
      const payload = {
        user_id: authData.user.id,
        content: JSON.stringify({
          drawing,
          preview,
          text: current?.text ?? '',
          text_elements: textElements.map(({ id, text, x, y }) => ({ id, text, x, y })),
        }),
        updated_at: new Date().toISOString(),
      };
      console.log("SAVING TO SUPABASE:", payload);
      let savedId: string;
      if (current) {
        const { data: updatedNote, error: saveError } = await supabase.from('whiteboard_notes')
          .update(payload)
          .eq('id', current.id)
          .eq('user_id', authData.user.id)
          .select('id')
          .maybeSingle();
        if (saveError) throw saveError;
        if (!updatedNote) throw new Error('لم يتم العثور على الملاحظة.');
        savedId = updatedNote.id;
      } else {
        const { data: insertedNote, error: saveError } = await supabase.from('whiteboard_notes')
          .insert(payload)
          .select('id')
          .single();
        if (saveError) throw saveError;
        if (!insertedNote) throw new Error('تعذر إنشاء الملاحظة.');
        savedId = insertedNote.id;
      }
      const saved: StickyNote = {
        id: savedId, drawing, preview, text: current?.text ?? '', textElements,
        createdAt,
        color: current?.color ?? draftNoteColor,
      };
      setNotes((currentNotes) => currentNotes.some((note) => note.id === current?.id)
        ? currentNotes.map((note) => note.id === current?.id ? saved : note)
        : [saved, ...currentNotes]);
      returnToList();
    } catch (error) {
      reportWhiteboardError('save', error);
    }
  };
  const deleteNote = async (event: React.MouseEvent, id: string) => {
    event.stopPropagation();
    if (!window.confirm('هل أنت متأكد من الحذف؟')) return;
    try {
      if (!supabase) throw new Error('إعدادات الاتصال غير مكتملة.');
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!authData.user) throw new Error('يرجى تسجيل الدخول مجدداً.');
      const { data: deletedNote, error } = await supabase.from('whiteboard_notes')
        .delete()
        .eq('id', id)
        .eq('user_id', authData.user.id)
        .select('id')
        .maybeSingle();
      if (error) throw error;
      if (!deletedNote) throw new Error('لم يتم العثور على الملاحظة.');
      setNotes((current) => current.filter((note) => note.id !== id));
    } catch (error) {
      reportWhiteboardError('delete', error);
    }
  };
  const updateNoteColor = (event: React.MouseEvent, id: string, color: StickyNoteColor) => {
    event.stopPropagation();
    setNotes((current) => current.map((note) => note.id === id ? { ...note, color } : note));
    setOpenPaletteNoteId(null);
  };
  const resetCanvasContext = () => {
    const context = canvasRef.current?.getContext('2d');
    if (!context) return;
    context.globalCompositeOperation = 'source-over';
    context.globalAlpha = 1;
    context.strokeStyle = drawingColor;
    context.fillStyle = drawingColor;
  };
  const chooseTool = (nextTool: 'pen' | 'eraser' | 'highlighter' | 'text') => {
    resetCanvasContext();
    setTool(nextTool);
  };
  const startColorPress = (nextTool: 'pen' | 'highlighter') => {
    if (colorPressTimerRef.current !== null) window.clearTimeout(colorPressTimerRef.current);
    colorPressTriggeredRef.current = false;
    colorPressToolRef.current = nextTool;
    colorPressTimerRef.current = window.setTimeout(() => {
      colorPressTimerRef.current = null;
      colorPressTriggeredRef.current = true;
      setColorPickerTool(nextTool);
    }, 500);
  };
  const endColorPress = (nextTool: 'pen' | 'highlighter') => {
    if (colorPressToolRef.current !== nextTool) return;
    if (colorPressTimerRef.current !== null) window.clearTimeout(colorPressTimerRef.current);
    colorPressTimerRef.current = null;
    if (!colorPressTriggeredRef.current) chooseTool(nextTool);
    colorPressToolRef.current = null;
  };
  const cancelColorPress = (nextTool: 'pen' | 'highlighter') => {
    if (colorPressToolRef.current !== nextTool) return;
    if (colorPressTimerRef.current !== null) window.clearTimeout(colorPressTimerRef.current);
    colorPressTimerRef.current = null;
    colorPressToolRef.current = null;
  };
  const choosePickerColor = (color: string) => {
    const targetTool = colorPickerTool ?? 'pen';
    resetCanvasContext();
    const context = canvasRef.current?.getContext('2d');
    if (context) {
      context.strokeStyle = color;
      context.fillStyle = color;
      context.globalCompositeOperation = 'source-over';
      context.globalAlpha = 1.0;
    }
    setDrawingColor(color);
    setTool(targetTool);
    setColorPickerTool(null);
  };
  const isCanvasTextInputVisible = canvasTextInput !== null;
  useEffect(() => {
    if (isCanvasTextInputVisible) canvasTextInputRef.current?.focus();
  }, [isCanvasTextInputVisible]);
  useEffect(() => () => {
    if (colorPressTimerRef.current !== null) window.clearTimeout(colorPressTimerRef.current);
  }, []);
  const getPoint = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current?.getBoundingClientRect() ?? event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };
  const findTextElementAt = (point: { x: number; y: number }) => {
    const canvas = canvasRef.current;
    const context = textCanvasRef.current?.getContext('2d');
    if (!canvas || !context) return undefined;
    context.font = CANVAS_TEXT_FONT;
    return [...textElements].reverse().find((element) => {
      const maxWidth = getCanvasTextMaxWidth(canvas);
      const lines = wrapTextLines(context, element.text, maxWidth);
      const width = Math.max(32, ...lines.map((line) => context.measureText(line).width));
      const isRTL = /[\u0600-\u06FF]/.test(element.text);
      const left = isRTL ? element.x - Math.min(width, maxWidth) : element.x;
      const right = isRTL ? element.x : element.x + Math.min(width, maxWidth);
      return point.x >= left - 8 && point.x <= right + 8 &&
        point.y >= element.y - 6 && point.y <= element.y + lines.length * CANVAS_TEXT_LINE_HEIGHT + 6;
    });
  };
  const getHighlighterColor = () => {
    const hex = drawingColor.replace('#', '');
    const r = Number.parseInt(hex.substring(0, 2), 16);
    const g = Number.parseInt(hex.substring(2, 4), 16);
    const b = Number.parseInt(hex.substring(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, 0.3)`;
  };
  const startDrawing = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    event.preventDefault();
    const canvas = event.currentTarget;
    const context = canvas.getContext('2d');
    if (!context) return;
    if (canvasTextInput) {
      commitCanvasText();
      return;
    }
    const point = getPoint(event);
    if (tool === 'text') {
      const existing = findTextElementAt(point);
      textCommitRef.current = false;
      setCanvasTextInput({
        id: existing?.id ?? crypto.randomUUID(),
        x: existing?.x ?? point.x,
        y: existing?.y ?? point.y,
        text: existing?.text ?? '',
        color: existing?.color ?? drawingColor,
      });
      return;
    }
    isDrawingRef.current = true;
    lastPointRef.current = point;
    canvas.setPointerCapture(event.pointerId);
    context.globalCompositeOperation = tool === 'eraser' ? 'destination-out' : 'source-over';
    context.globalAlpha = 1.0;
    context.lineWidth = tool === 'eraser' ? 20 : tool === 'highlighter' ? 18 : 3;
    context.fillStyle = tool === 'highlighter' ? getHighlighterColor() : drawingColor;
    context.beginPath();
    context.arc(point.x, point.y, tool === 'eraser' ? 10 : tool === 'highlighter' ? 9 : 1.5, 0, Math.PI * 2);
    context.fill();
  };
  const commitCanvasText = () => {
    if (!canvasTextInput || textCommitRef.current) return;
    textCommitRef.current = true;
    setIsCanvasTextInputFocused(false);
    const committed = canvasTextInput;
    setTextElements((current) => {
      if (!committed.text.trim()) return current.filter((element) => element.id !== committed.id);
      const updated: CanvasTextElement = {
        id: committed.id, text: committed.text, x: committed.x, y: committed.y,
        color: committed.color,
      };
      return current.some((element) => element.id === updated.id)
        ? current.map((element) => element.id === updated.id ? updated : element)
        : [...current, updated];
    });
    resetCanvasContext();
    setCanvasTextInput(null);
  };
  const continueDrawing = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || !lastPointRef.current) return;
    event.preventDefault();
    const context = event.currentTarget.getContext('2d');
    if (!context) return;
    const point = getPoint(event);
    context.globalCompositeOperation = tool === 'eraser' ? 'destination-out' : 'source-over';
    context.globalAlpha = 1.0;
    context.strokeStyle = tool === 'highlighter' ? getHighlighterColor() : drawingColor;
    context.lineWidth = tool === 'eraser' ? 20 : tool === 'highlighter' ? 18 : 3;
    context.lineCap = 'round';
    context.lineJoin = 'round';
    context.beginPath();
    context.moveTo(lastPointRef.current.x, lastPointRef.current.y);
    context.lineTo(point.x, point.y);
    context.stroke();
    lastPointRef.current = point;
  };
  const finishDrawing = () => {
    isDrawingRef.current = false;
    lastPointRef.current = null;
    resetCanvasContext();
  };
  const clearCanvas = () => {
    if (!window.confirm('هل أنت متأكد من مسح الرسم؟')) return;
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    const ratio = window.devicePixelRatio || 1;
    context.clearRect(0, 0, canvas.width / ratio, canvas.height / ratio);
    const textCanvas = textCanvasRef.current;
    const textContext = textCanvas?.getContext('2d');
    if (textCanvas && textContext) textContext.clearRect(0, 0, textCanvas.width / ratio, textCanvas.height / ratio);
    textCommitRef.current = true;
    setIsCanvasTextInputFocused(false);
    setTextElements([]);
    setCanvasTextInput(null);
  };
  const pickerColors = ['#173F35', '#D6A84F', '#789477', '#000000', '#4F86C6', '#C45A78', '#8B5E9E', '#E07A3F'];
  const canvasNoteColor = notes.find((note) => note.id === editingNoteId)?.color ?? draftNoteColor;
  const textInputCanvasHeight = canvasRef.current?.clientHeight ?? 240;
  const MAX_TEXT_WIDTH = getCanvasTextMaxWidth();
  const textInputIsRTL = /[\u0600-\u06FF]/.test(canvasTextInput?.text ?? '');
  const textMeasureContext = textCanvasRef.current?.getContext('2d') ?? null;
  const textInputRows = canvasTextInput && textMeasureContext
    ? Math.max(1, wrapTextLines(textMeasureContext, canvasTextInput.text, MAX_TEXT_WIDTH).length)
    : 1;
  const textInputHeight = Math.max(
    CANVAS_TEXT_LINE_HEIGHT + 4,
    Math.min(textInputRows * CANVAS_TEXT_LINE_HEIGHT + 4, textInputCanvasHeight - (canvasTextInput?.y ?? 0) - 8),
  );

  if (viewMode === 'canvas') return <main className="screen" dir="rtl" style={{ height: '100dvh', minHeight: '100dvh', paddingBottom: 0, overflow: 'hidden' }}>
    <div style={{ position: 'absolute', zIndex: 5, top: 'max(14px, env(safe-area-inset-top))', left: 16, right: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
      <button type="button" onClick={returnToList} className="flex items-center gap-2 rounded-full px-4 py-2 font-bold text-[#173F35]" style={{ background: '#fffdf8', boxShadow: '0 4px 16px rgba(23,63,53,.13)' }}>
        <ChevronLeft size={18} /> رجوع
      </button>
      <button type="button" onClick={saveNote} className="flex items-center gap-2 rounded-full px-5 py-2 font-bold text-[#173F35]" style={{ background: '#D6A84F', boxShadow: '0 4px 16px rgba(23,63,53,.13)' }}>
        <CheckCircle2 size={17} /> حفظ
      </button>
    </div>
    <section
      className="absolute overflow-hidden rounded-3xl"
      aria-label="مساحة الرسم"
      style={{
        inset: '70px 14px 14px', background: canvasNoteColor, border: '1px solid rgba(120,148,119,.35)',
        boxShadow: '0 22px 55px rgba(23,63,53,.22)',
      }}
    >
      <canvas
        ref={canvasRef}
        aria-label="لوحة رسم"
        tabIndex={0}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', background: 'transparent', touchAction: 'none', cursor: tool === 'eraser' ? 'cell' : tool === 'text' ? 'text' : 'crosshair' }}
        onPointerDown={startDrawing}
        onPointerMove={continueDrawing}
        onPointerUp={finishDrawing}
        onPointerCancel={finishDrawing}
      />
      <canvas
        ref={textCanvasRef}
        aria-hidden="true"
        style={{ position: 'absolute', zIndex: 1, inset: 0, width: '100%', height: '100%', pointerEvents: 'none', background: 'transparent' }}
      />
      {canvasTextInput && <textarea
        ref={canvasTextInputRef}
        autoFocus
        rows={textInputRows}
        value={canvasTextInput.text}
        onChange={(event) => setCanvasTextInput((current) => current ? { ...current, text: event.target.value } : current)}
        onFocus={() => setIsCanvasTextInputFocused(true)}
        onBlur={() => {
          setIsCanvasTextInputFocused(false);
          commitCanvasText();
        }}
        dir="auto"
        aria-label="النص المراد إضافته إلى الرسم"
        placeholder=""
        style={{
          position: 'absolute', zIndex: 4, left: '5%', top: canvasTextInput.y,
          width: '90%', maxWidth: MAX_TEXT_WIDTH, height: textInputHeight,
          minHeight: CANVAS_TEXT_LINE_HEIGHT + 4, maxHeight: Math.max(CANVAS_TEXT_LINE_HEIGHT + 4, textInputCanvasHeight - canvasTextInput.y),
          margin: 0, padding: 0, border: 0, borderRadius: 0, outline: 'none', resize: 'none',
          overflow: 'auto', background: 'transparent', color: canvasTextInput.color, caretColor: canvasTextInput.color,
          boxShadow: 'none', fontFamily: CANVAS_TEXT_FONT_FAMILY, fontSize: CANVAS_TEXT_FONT_SIZE, fontWeight: CANVAS_TEXT_FONT_WEIGHT,
          lineHeight: `${CANVAS_TEXT_LINE_HEIGHT}px`, direction: textInputIsRTL ? 'rtl' : 'ltr',
          textAlign: textInputIsRTL ? 'right' : 'left', whiteSpace: 'pre-wrap', overflowWrap: 'break-word',
        }}
      />}
      <div
        role="toolbar"
        aria-label="أدوات الرسم"
        style={{
          position: 'absolute', zIndex: 3, right: 9, top: '50%', transform: 'translateY(-50%)',
          display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, padding: 8,
          borderRadius: 24, background: 'rgba(255,253,248,.94)', boxShadow: '0 8px 26px rgba(23,63,53,.18)',
          opacity: tool === 'text' && isCanvasTextInputFocused ? 0 : 1,
          pointerEvents: tool === 'text' && isCanvasTextInputFocused ? 'none' : 'auto',
          transition: 'opacity 180ms ease',
        }}
      >
        <button
          type="button" aria-label="قلم" aria-pressed={tool === 'pen'}
          onMouseDown={(event) => { event.preventDefault(); startColorPress('pen'); }}
          onMouseUp={() => endColorPress('pen')}
          onMouseLeave={() => cancelColorPress('pen')}
          onTouchStart={(event) => { event.preventDefault(); startColorPress('pen'); }}
          onTouchEnd={() => endColorPress('pen')}
          onTouchCancel={() => cancelColorPress('pen')}
          onClick={(event) => { if (event.detail === 0) chooseTool('pen'); }}
          style={{ width: 40, height: 40, border: 0, borderRadius: 14, background: tool === 'pen' ? '#D6A84F' : 'transparent', color: '#173F35' }}
        ><Pencil size={18} /></button>
        <button
          type="button" aria-label="ممحاة" aria-pressed={tool === 'eraser'}
          onClick={() => chooseTool('eraser')}
          style={{ width: 40, height: 40, border: 0, borderRadius: 14, background: tool === 'eraser' ? '#D6A84F' : 'transparent', color: '#173F35' }}
        ><Eraser size={18} /></button>
        <button
          type="button" aria-label="قلم تمييز" aria-pressed={tool === 'highlighter'}
          onMouseDown={(event) => { event.preventDefault(); startColorPress('highlighter'); }}
          onMouseUp={() => endColorPress('highlighter')}
          onMouseLeave={() => cancelColorPress('highlighter')}
          onTouchStart={(event) => { event.preventDefault(); startColorPress('highlighter'); }}
          onTouchEnd={() => endColorPress('highlighter')}
          onTouchCancel={() => cancelColorPress('highlighter')}
          onClick={(event) => { if (event.detail === 0) chooseTool('highlighter'); }}
          style={{ width: 40, height: 40, border: 0, borderRadius: 14, background: tool === 'highlighter' ? '#D6A84F' : 'transparent', color: '#173F35' }}
        ><Highlighter size={18} /></button>
        <button type="button" aria-label="أداة النص" aria-pressed={tool === 'text'} onClick={() => chooseTool('text')} style={{ width: 40, height: 40, border: 0, borderRadius: 14, background: tool === 'text' ? '#D6A84F' : 'transparent', color: '#173F35' }}><Type size={18} /></button>
        <button type="button" aria-label="مسح الرسم" onClick={clearCanvas} style={{ width: 40, height: 40, border: 0, borderRadius: 14, background: '#fae9e6', color: '#c24136' }}><Trash2 size={18} /></button>
      </div>
      {colorPickerTool && <div
        role="dialog"
        aria-modal="true"
        aria-label={colorPickerTool === 'pen' ? 'ألوان القلم' : 'ألوان قلم التمييز'}
        style={{
          position: 'fixed', inset: 0, zIndex: 20, display: 'grid', placeItems: 'center',
          padding: 20, background: 'rgba(23,63,53,.28)',
        }}
        onClick={() => setColorPickerTool(null)}
      >
        <div
          onClick={(event) => event.stopPropagation()}
          style={{ width: 'min(320px, 100%)', padding: 20, borderRadius: 24, background: '#F5F0E6', boxShadow: '0 20px 50px rgba(23,63,53,.24)' }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18, color: '#173F35', fontWeight: 700 }}>
            <span>{colorPickerTool === 'pen' ? 'اختر لون القلم' : 'اختر لون التمييز'}</span>
            <button type="button" aria-label="إغلاق لوحة الألوان" onClick={() => setColorPickerTool(null)} style={{ display: 'grid', placeItems: 'center', width: 34, height: 34, border: 0, borderRadius: '50%', background: '#fffdf8', color: '#173F35' }}><X size={17} /></button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 14 }}>
            {pickerColors.map((color) => <button
              key={color}
              type="button"
              aria-label={`اختيار اللون ${color}`}
              aria-pressed={drawingColor === color}
              onClick={() => choosePickerColor(color)}
              style={{
                width: 42, height: 42, justifySelf: 'center', border: '2px solid #fffdf8',
                borderRadius: '50%', background: color, outline: drawingColor === color ? '3px solid #D6A84F' : 'none',
              }}
            />)}
          </div>
        </div>
      </div>}
    </section>
  </main>;

  return <main className="screen" dir="rtl">
    <ScreenHeader showBell={false} />
    <div className="page-wrap whiteboard-page">
      <div className="eyebrow">مساحة أفكارك</div>
      <h1 className="page-title">لوحة الأفكار</h1>
      <p className="welcome-copy">ملاحظاتك ورسوماتك محفوظة في مكان واحد.</p>
      {notes.length === 0
        ? <div className="whiteboard-note-card mt-5 p-8 text-center text-[#789477]">لا توجد ملاحظات بعد. أضيفي أول ملاحظة من الزر الذهبي.</div>
        : <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(145px, 1fr))', gap: 18, padding: '18px 4px 110px' }}>
          {notes.map((note, index) => <article
            key={note.id}
            role="button"
            tabIndex={0}
            aria-label={`فتح الملاحظة ${index + 1}`}
            onClick={() => openNote(note.id)}
            onKeyDown={(event) => {
              if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) {
                event.preventDefault();
                openNote(note.id);
              }
            }}
            className="relative cursor-pointer overflow-visible rounded-2xl border p-3 shadow-lg"
            style={{
              minHeight: 158, background: note.color, borderColor: 'rgba(214,168,79,.5)',
              boxShadow: '0 12px 24px rgba(23,63,53,.13)', transform: `rotate(${index % 2 ? 1.5 : -1.5}deg)`,
            }}
          >
            <button
              type="button"
              aria-label={`حذف الملاحظة ${index + 1}`}
              onClick={(event) => deleteNote(event, note.id)}
              className="rounded-full bg-red-100 p-2 text-red-500"
              style={{ position: 'absolute', top: 8, right: 8, zIndex: 2, minWidth: 36, minHeight: 36, display: 'grid', placeItems: 'center' }}
            ><Trash2 size={16} /></button>
            <button
              type="button"
              aria-label={`تغيير لون الملاحظة ${index + 1}`}
              aria-expanded={openPaletteNoteId === note.id}
              onClick={(event) => {
                event.stopPropagation();
                setOpenPaletteNoteId((current) => current === note.id ? null : note.id);
              }}
              className="rounded-full bg-white/80 p-2 text-[#173F35]"
              style={{ position: 'absolute', top: 8, right: 50, zIndex: 2, minWidth: 36, minHeight: 36, display: 'grid', placeItems: 'center' }}
            ><Palette size={16} /></button>
            {openPaletteNoteId === note.id && <div
              role="group"
              aria-label="ألوان الملاحظة"
              onClick={(event) => event.stopPropagation()}
              style={{
                position: 'absolute', top: 49, right: 8, zIndex: 4, display: 'flex', gap: 4,
                padding: 6, borderRadius: 16, background: '#fffdf8', boxShadow: '0 8px 20px rgba(23,63,53,.2)',
              }}
            >
              {notePalette.map((option) => <button
                key={option.color}
                type="button"
                aria-label={option.label}
                aria-pressed={note.color === option.color}
                onClick={(event) => updateNoteColor(event, note.id, option.color)}
                style={{
                  width: 19, height: 19, flex: '0 0 auto', padding: 0, borderRadius: '50%',
                  background: option.color, border: '1px solid rgba(23,63,53,.2)',
                  outline: note.color === option.color ? '2px solid #173F35' : 'none',
                }}
              />)}
            </div>}
            {note.preview || note.drawing
              ? <img src={note.preview ?? note.drawing ?? undefined} alt="" style={{ width: '100%', height: 130, objectFit: 'contain', marginTop: 10 }} />
              : <p style={{ margin: '48px 4px 8px', color: '#173F35', fontSize: 13, lineHeight: 1.7, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{note.text || 'ملاحظة جديدة'}</p>}
          </article>)}
        </div>}
    </div>
    <button
      type="button"
      onClick={openNewNote}
      aria-label="إضافة ملاحظة"
      className="fixed z-20 grid place-items-center rounded-full text-[#173F35] shadow-2xl"
      style={{ left: 22, bottom: 'calc(98px + env(safe-area-inset-bottom))', width: 58, height: 58, border: 0, background: '#D6A84F' }}
    ><Plus size={28} /></button>
    <BottomNav />
  </main>;
}

function ProfileScreen() {
  const navigate = useNavigate();
  const [profileName, setProfileName] = useState('');
  const [profileStats, setProfileStats] = useState({ lessonsCompleted: 0, points: 0, streak: 0 });
  const [weeklyActivity, setWeeklyActivity] = useState([
    ['ح', 0], ['ن', 1], ['ث', 2], ['ر', 3], ['خ', 4], ['ج', 5], ['س', 6],
  ].map(([day, weekday]) => ({ day: String(day), weekday: Number(weekday), count: 0, height: 5 })));
  const [weeklySummary, setWeeklySummary] = useState<{
    hours: number;
    minutes: number;
    changePercent: number | null;
    totalActivities: number;
  }>({ hours: 0, minutes: 0, changePercent: 0, totalActivities: 0 });
  const [progressSubjects, setProgressSubjects] = useState<{
    id: string;
    title: string;
    completed: number;
    total: number;
  }[]>([]);
  const [signingOut, setSigningOut] = useState(false);
  const currentWeekday = new Date().getDay();

  useEffect(() => {
    let active = true;
    const loadProfile = async () => {
      if (!supabase) return;
      const { data, error } = await supabase.auth.getUser();
      if (error) throw error;
      const user = data.user;
      const fullName = String(user?.user_metadata?.full_name ?? '').trim();
      const name = fullName || user?.email?.split('@')[0] || '';
      if (active) setProfileName(name);
      if (!user) return;
      const [progressResult, documentsResult, lessonContentResult] = await Promise.all([
        supabase
          .from('user_progress')
          .select('lesson_id,status,created_at')
          .eq('user_id', user.id)
          .eq('status', 'completed'),
        supabase
          .from('documents')
          .select('id,title,subject_id')
          .eq('user_id', user.id),
        supabase
          .from('lesson_content')
          .select('document_id,lesson_index')
          .eq('user_id', user.id),
      ]);
      if (progressResult.error) throw progressResult.error;
      if (documentsResult.error) throw documentsResult.error;
      if (lessonContentResult.error) console.error('Profile lesson content error:', lessonContentResult.error);
      const rows = progressResult.data ?? [];
      const completedRows = (rows ?? []).filter((row) => row.status === 'completed');
      const lessonsCompleted = completedRows.length;
      const points = lessonsCompleted * 100;
      const activities = (rows ?? []).flatMap((row) => {
        if (typeof row.created_at !== 'string') return [];
        const date = new Date(row.created_at);
        return Number.isNaN(date.getTime()) ? [] : [{ date }];
      });
      const dateKey = (date: Date) =>
        `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
      const activityDates = new Set(activities.map(({ date }) => dateKey(date)));
      const streakCursor = new Date();
      streakCursor.setHours(0, 0, 0, 0);
      if (!activityDates.has(dateKey(streakCursor))) {
        streakCursor.setDate(streakCursor.getDate() - 1);
      }
      let streak = 0;
      while (activityDates.has(dateKey(streakCursor))) {
        streak += 1;
        streakCursor.setDate(streakCursor.getDate() - 1);
      }
      const now = new Date();
      const thisWeekCutoff = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      const lastWeekCutoff = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);
      const dayCounts = Array(7).fill(0) as number[];
      let thisWeekTotal = 0;
      let lastWeekTotal = 0;
      activities.forEach(({ date }) => {
        if (date >= thisWeekCutoff && date <= now) {
          thisWeekTotal += 1;
          dayCounts[date.getDay()] += 1;
        } else if (date >= lastWeekCutoff && date < thisWeekCutoff) {
          lastWeekTotal += 1;
        }
      });
      const maxDailyActivity = Math.max(...dayCounts);
      const nextWeeklyActivity = [
        ['ح', 0], ['ن', 1], ['ث', 2], ['ر', 3], ['خ', 4], ['ج', 5], ['س', 6],
      ].map(([day, weekday]) => {
        const dayIndex = Number(weekday);
        const count = dayCounts[dayIndex];
        return {
          day: String(day),
          weekday: dayIndex,
          count,
          height: maxDailyActivity === 0 ? 5 : Math.max(5, Math.round((count / maxDailyActivity) * 100)),
        };
      });
      const changePercent = lastWeekTotal === 0
        ? (thisWeekTotal === 0 ? 0 : null)
        : Math.round(((thisWeekTotal - lastWeekTotal) / lastWeekTotal) * 100);
      const estimatedMinutes = thisWeekTotal * 15;
      const documents = documentsResult.data ?? [];
      const rootDocuments = documents.filter((document) => !document.subject_id);
      const completedLessonIds = new Set(completedRows.map((row) => row.lesson_id));
      const lessonIndicesByDocument = new Map<string, Set<number>>();
      (lessonContentResult.data ?? []).forEach((row) => {
        if (typeof row.document_id !== 'string' || !Number.isInteger(row.lesson_index)) return;
        const indices = lessonIndicesByDocument.get(row.document_id) ?? new Set<number>();
        indices.add(Number(row.lesson_index));
        lessonIndicesByDocument.set(row.document_id, indices);
      });
      const nextProgressSubjects = rootDocuments.map((subject) => {
        const sourceDocuments = [
          subject,
          ...documents.filter((document) => document.subject_id === subject.id),
        ];
        let total = 0;
        let completed = 0;
        sourceDocuments.forEach((source) => {
          const cachedLessons = readCachedLessons(source.id);
          const cachedContentIndices = [...(lessonIndicesByDocument.get(source.id) ?? [])];
          const lessonIds = cachedLessons
            ? cachedLessons.map((lesson) => lesson.id)
            : cachedContentIndices.length
              ? cachedContentIndices.map((index) => makeLessonId(source.id, index))
              : [makeLessonId(source.id, 0)];
          total += lessonIds.length;
          completed += lessonIds.filter((id) => completedLessonIds.has(id)).length;
        });
        return { id: subject.id, title: subject.title, completed, total };
      });
      if (active) {
        setProfileStats({ lessonsCompleted, points, streak });
        setWeeklyActivity(nextWeeklyActivity);
        setWeeklySummary({
          hours: Math.floor(estimatedMinutes / 60),
          minutes: estimatedMinutes % 60,
          changePercent,
          totalActivities: thisWeekTotal,
        });
        setProgressSubjects(nextProgressSubjects);
      }
    };
    loadProfile().catch((error) => console.error(error));
    return () => { active = false; };
  }, []);

  const editProfileName = async () => {
    if (!supabase) return;
    const nextName = window.prompt('اكتب اسمك الجديد', profileName)?.trim();
    if (!nextName) return;
    try {
      const { data, error } = await supabase.auth.updateUser({ data: { full_name: nextName } });
      if (error) throw error;
      const fullName = String(data.user.user_metadata?.full_name ?? '').trim();
      setProfileName(fullName || nextName);
    } catch (error) {
      console.error(error);
      showCustomModal('تعذر تحديث الاسم. حاول مرة أخرى.');
    }
  };

  const logout = async () => {
    if (!supabase || !window.confirm('هل أنت متأكد من تسجيل الخروج؟')) return;
    setSigningOut(true);
    try {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      setProfileName('');
      setProfileStats({ lessonsCompleted: 0, points: 0, streak: 0 });
      setWeeklyActivity((current) => current.map((day) => ({ ...day, count: 0, height: 5 })));
      setWeeklySummary({ hours: 0, minutes: 0, changePercent: 0, totalActivities: 0 });
      setProgressSubjects([]);
      navigate('/', { replace: true });
    } catch (error) {
      console.error('Profile sign-out error:', error);
      showCustomModal('تعذر تسجيل الخروج. حاول مرة أخرى.');
    } finally {
      setSigningOut(false);
    }
  };

  return <main className="screen" dir="rtl">
    <ScreenHeader showBell={false} />
    <div className="page-wrap"><div className="eyebrow">مساحتي</div><h1 className="page-title">ملفي الشخصي</h1></div>
    <section className="profile-hero">
      <span className="level-chip">المستوى ٥ · مستكشفة</span>
      <div className="profile-main"><div className="profile-avatar">{profileName.slice(0, 1) || '؟'}</div><div><div className="profile-name-row"><h1>{profileName || 'المستخدم'}</h1><button className="profile-edit-button" type="button" aria-label="تعديل الاسم" onClick={editProfileName}><Pencil size={14} /></button></div><p>تنمو بالمعرفة كل يوم</p></div></div>
      <div className="profile-stats">
        <div className="profile-stat"><strong>{profileStats.lessonsCompleted.toLocaleString('ar')}</strong><span>درساً مكتملاً</span></div>
        <div className="profile-stat"><strong>{profileStats.streak.toLocaleString('ar')}</strong><span>أيام متتالية</span></div>
        <div className="profile-stat"><strong>{profileStats.points.toLocaleString('ar')}</strong><span>نقطة نمو</span></div>
      </div>
    </section>
    <div className="section-head"><h2>نشاط هذا الأسبوع</h2><span>آخر ٧ أيام</span></div>
    <section className="weekly-card" aria-label="نشاط التعلم خلال الأسبوع">
      <div className="weekly-top">
        <strong>{weeklySummary.totalActivities === 0
          ? 'تعلّمتِ 0 ساعات'
          : `تعلّمتِ ${weeklySummary.hours.toLocaleString('ar')} ساعات و ${weeklySummary.minutes.toLocaleString('ar')} دقيقة`}</strong>
        <span>{weeklySummary.changePercent === null
          ? 'نشاط جديد هذا الأسبوع'
          : `${weeklySummary.changePercent > 0 ? '+' : ''}${weeklySummary.changePercent.toLocaleString('ar')}٪ من الأسبوع الماضي`}</span>
      </div>
      <div className="week-bars">
        {weeklyActivity.map(({ day, weekday, height }) => <div key={weekday} className={`week-day ${weekday === currentWeekday ? 'today' : ''}`}><div className="bar-track"><div className="bar-fill" style={{ height: `${height}%` }} /></div><span>{day}</span></div>)}
      </div>
    </section>
    <div className="section-head"><h2>رحلة تقدّمي</h2><span>عرض المسار</span></div>
    <div className="progress-list">
      {progressSubjects.length
        ? progressSubjects.map((subject) => <div className="progress-item" key={subject.id}>
          <div className="progress-icon"><BookOpen size={20} /></div>
          <div className="progress-copy"><strong>{subject.title}</strong><small>{subject.completed.toLocaleString('ar')} من {subject.total.toLocaleString('ar')} دروس</small></div>
          <span className="progress-value">{subject.total ? Math.round((subject.completed / subject.total) * 100).toLocaleString('ar') : '0'}٪</span>
        </div>)
        : <p className="progress-item">لم تقم برفع أي مواد بعد</p>}
    </div>
    <p className="profile-footnote">كل خطوة تعلّم هي بذرة لمستقبل أجمل.</p>
    <button
      type="button"
      className="mx-auto my-4 block rounded-xl border border-red-300 px-4 py-3 text-sm font-semibold text-red-700"
      disabled={signingOut}
      onClick={logout}
    >{signingOut ? 'جارٍ تسجيل الخروج...' : 'تسجيل الخروج / تبديل الحساب'}</button>
    <BottomNav />
  </main>;
}

function AuthScreen() {
  const [mode, setMode] = useState<'login' | 'signup'>('signup');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [gender, setGender] = useState<'male' | 'female'>('male');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase) {
      setError('إعدادات تسجيل الدخول غير مكتملة.');
      return;
    }
    setBusy(true);
    setMessage('');
    setError('');
    try {
      if (mode === 'login') {
        const { error: authError } = await supabase.auth.signInWithPassword({ email, password });
        if (authError) throw authError;
      } else {
        const { data, error: authError } = await supabase.auth.signUp({ email, password });
        if (authError) throw authError;
        if (!data.session) setMessage('تحقق من بريدك الإلكتروني لإكمال التسجيل.');
      }
    } catch (authError) {
      const detail = authError instanceof Error ? authError.message.toLowerCase() : String(authError).toLowerCase();
      const existingAccount = mode === 'signup' && /(already registered|already exists|user exists|email.*already)/.test(detail);
      if (existingAccount) {
        setMode('login');
        setError('هذا الحساب موجود بالفعل. يرجى تسجيل الدخول.');
      } else {
        setError(mode === 'login' ? 'تعذر تسجيل الدخول. تحقق من البريد وكلمة المرور.' : 'تعذر إنشاء الحساب. تحقق من البيانات وحاول مجدداً.');
      }
    } finally {
      setBusy(false);
    }
  };

  return <main className="auth-screen h-screen w-screen h-[100dvh] overflow-hidden relative m-0 p-0 bg-[#F5F0E6]" dir="ltr">
    <img className="auth-fullscreen-background" src={loginBackground} alt="" aria-hidden="true" />
    <div className="auth-artboard relative">
      <img
        className="auth-background-image w-full h-full object-contain bg-center bg-no-repeat"
        src={loginBackground}
        alt=""
        aria-hidden="true"
      />
      <div style={{
        position: 'absolute', zIndex: 10, left: '69%', top: '-0.4%', width: 61, height: 61,
        overflow: 'hidden', borderRadius: '50%', background: '#153820',
      }}>
        <img
          src="/IMG-20261125-WA0033(1).jpg"
          alt="Logo"
          className="w-20 h-20 object-contain mx-auto mix-blend-multiply"
          style={{ transform: 'scale(.76)', transformOrigin: 'top left', clipPath: 'circle(47% at 50% 50%)' }}
        />
      </div>
      <div dir="ltr" style={{
        position: 'absolute', zIndex: 2, left: '54%', top: '10.7%', width: '42%', height: '4.5%',
        display: 'grid', placeItems: 'center', overflow: 'hidden', whiteSpace: 'nowrap',
        background: '#193A23', color: '#F5E6C5', fontSize: 'clamp(12px, 3.7vw, 16px)',
        fontWeight: 700, textAlign: 'center',
      }}>KHAWARIZM | خوارزم</div>
      <div style={{
        position: 'absolute', zIndex: 2, left: '54%', top: '31.8%', width: '42%', height: '2.5%',
        display: 'grid', placeItems: 'center', overflow: 'hidden',
        background: '#F4E7CB', color: '#2E3E2D', fontSize: 'clamp(7px, 2vw, 9px)',
        whiteSpace: 'nowrap', textAlign: 'center',
      }}>Join KHAWARIZM and start learning smarter</div>
      <form className="auth-overlay-form relative w-full h-full" onSubmit={submit} aria-label={mode === 'signup' ? 'Create Your Account' : 'Log In'}>
        <label className="sr-only" htmlFor="auth-email">Username</label>
        <input
          className="auth-overlay-input auth-overlay-username"
          id="auth-email"
          type="email"
          autoComplete="email"
          placeholder="Username"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <label className="sr-only" htmlFor="auth-password">Password</label>
        <input
          className="auth-overlay-input auth-overlay-password"
          id="auth-password"
          type="password"
          autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
          placeholder="Password"
          minLength={6}
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        <button
          type="button"
          className={`auth-overlay-gender auth-overlay-male ${gender === 'male' ? 'active' : ''}`}
          aria-label="Male"
          aria-pressed={gender === 'male'}
          onClick={() => setGender('male')}
        />
        <button
          type="button"
          className={`auth-overlay-gender auth-overlay-female ${gender === 'female' ? 'active' : ''}`}
          aria-label="Female"
          aria-pressed={gender === 'female'}
          onClick={() => setGender('female')}
        />
        <button
          className="auth-overlay-submit"
          type="submit"
          disabled={busy}
          aria-label={busy ? 'Please wait' : mode === 'login' ? 'Log In' : 'Sign Up'}
        />
        {error && <p className="auth-overlay-feedback auth-error" role="alert">{error}</p>}
        {message && <p className="auth-overlay-feedback auth-message" role="status">{message}</p>}
      </form>
    </div>
    <button
      type="button"
      className="auth-mode-toggle"
      dir="rtl"
      onClick={() => {
        setMode((current) => current === 'signup' ? 'login' : 'signup');
        setError('');
        setMessage('');
      }}
    >
      {mode === 'signup' ? 'لديك حساب؟ تسجيل الدخول' : 'ليس لديك حساب؟ إنشاء حساب'}
    </button>
  </main>;
}

function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [modalConfig, setModalConfig] = useState({ isOpen: false, message: '' });

  useEffect(() => {
    const presentModal = (message: string) => setModalConfig({ isOpen: true, message });
    customModalHandler = presentModal;
    pendingCustomModalMessages.splice(0).forEach(presentModal);
    return () => {
      if (customModalHandler === presentModal) customModalHandler = null;
    };
  }, []);

  useEffect(() => {
    if (!supabase) {
      setAuthReady(true);
      return;
    }
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (active) {
        setSession(data.session);
        setAuthReady(true);
      }
    }).catch(() => {
      if (active) setAuthReady(true);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setAuthReady(true);
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const modal = <CustomModal
    isOpen={modalConfig.isOpen}
    message={modalConfig.message}
    onClose={() => setModalConfig({ isOpen: false, message: '' })}
  />;
  if (!authReady) return <><main className="auth-screen" dir="rtl"><section className="auth-card">جارٍ التحقق من الحساب...</section></main>{modal}</>;
  if (!session) return <><AuthScreen />{modal}</>;

  return <>
    <BrowserRouter>
      <div className="app-shell" key={session.user.id}>
        <Routes>
          <Route path="/" element={<LibraryScreen />} />
          <Route path="/map/:subjectId" element={<MapScreen />} />
          <Route path="/reels" element={<ReelsScreen />} />
          <Route path="/quiz" element={<QuizScreen />} />
          <Route path="/tutor" element={<TutorScreen />} />
          <Route path="/whiteboard" element={<WhiteboardScreen />} />
          <Route path="/profile" element={<ProfileScreen />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        <BottomNav />
      </div>
    </BrowserRouter>
    {modal}
  </>;
}

export default App;
