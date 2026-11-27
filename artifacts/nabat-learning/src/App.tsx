const uint8ArrayPrototype = Uint8Array.prototype as unknown as {
  toHex?: (this: Uint8Array) => string;
};
if (typeof uint8ArrayPrototype.toHex !== 'function') {
  uint8ArrayPrototype.toHex = function () {
    return Array.from(this).map((byte) => byte.toString(16).padStart(2, '0')).join('');
  };
}

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  Atom, Award, BookOpen, Bookmark, ChevronLeft, CircleHelp, Edit3, Heart, Library,
  MessageSquare, MoreHorizontal, Pencil, Play, Plus, Send, Sparkles, User,
  Volume2, X, type LucideIcon,
} from 'lucide-react';
import { type Session } from '@supabase/supabase-js';
import * as pdfjsLib from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.mjs?url';
import logo from '../../../attached_assets/IMG-20261125-WA0032_1795724578061.jpg';
import supabase from '@/lib/supabase.js';

type ChatMessage = { role: 'assistant' | 'user'; text: string; time: string };
pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;
const getErrorMessage = (error: unknown) =>
  error instanceof Error ? error.message : JSON.stringify(error) || String(error);

const navigation: { label: string; route: string; icon: LucideIcon; key: string }[] = [
  { label: 'المكتبة', route: '/', icon: Library, key: 'library' },
  { label: 'المساعد', route: '/tutor', icon: MessageSquare, key: 'tutor' },
  { label: 'السبورة', route: '/whiteboard', icon: Edit3, key: 'whiteboard' },
  { label: 'ملفي', route: '/profile', icon: User, key: 'profile' },
];

const lessonData = [
  { title: 'الدرس الأول', detail: 'ابدأ رحلتك مع أساسيات المادة', time: '١٢ دقيقة', position: '1' },
  { title: 'الدرس الثاني', detail: 'اكتشف فكرة جديدة خطوة بخطوة', time: '١٥ دقيقة', position: '2' },
];

function Brand() {
  return <div className="brand">
    <img src={logo} alt="شعار خوارزم" className="brand-mark" />
    <div><div className="brand-name">خوارزم</div><div className="brand-sub">نتعلّم وننمو</div></div>
  </div>;
}

function BottomNav() {
  const location = useLocation();
  const active = location.pathname === '/' || location.pathname.startsWith('/map/')
    ? 'library'
    : location.pathname.slice(1);
  return <nav className="bottom-nav" aria-label="التنقل الرئيسي" dir="rtl">
    {navigation.map(({ label, route, icon: Icon, key }) => (
      <Link
        key={key}
        to={route}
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
  const [uploading, setUploading] = useState(false);
  const [documents, setDocuments] = useState<{ id: string; title: string }[]>([]);
  const [loadingDocuments, setLoadingDocuments] = useState(true);
  const [documentsError, setDocumentsError] = useState('');

  useEffect(() => {
    let active = true;
    const loadDocuments = async () => {
      if (!supabase) throw new Error('Supabase is not configured');
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!authData.user) return;
      const { data, error } = await supabase
        .from('documents')
        .select('id,title')
        .eq('user_id', authData.user.id)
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

  const openPdfPicker = async () => {
    if (!supabase) {
      window.alert('إعدادات تسجيل الدخول غير مكتملة.');
      return;
    }
    try {
      const { data, error } = await supabase.auth.getUser();
      if (error) throw error;
      if (!data.user) {
        window.alert('يرجى تسجيل الدخول أولاً.');
        return;
      }
      fileInput.current?.click();
    } catch {
      window.alert('تعذر التحقق من الحساب. حاول تسجيل الدخول مجدداً.');
    }
  };

  const uploadPdf = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      window.alert('الملف كبير جداً. الحد الأقصى 5 ميجابايت.');
      return;
    }
    if (!supabase) {
      window.alert('إعدادات تسجيل الدخول غير مكتملة.');
      return;
    }

    setUploading(true);
    try {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!authData.user) throw new Error('No signed-in user');
      const userId = authData.user.id;

      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const { count, error: quotaError } = await supabase
        .from('documents')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId)
        .gte('created_at', today.toISOString());
      if (quotaError) throw quotaError;
      if ((count ?? 0) >= 5) {
        window.alert('لقد وصلت للحد الأقصى اليومي (5 ملفات).');
        return;
      }

      let extractedText = '';
      try {
        const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
        const pages: string[] = [];
        for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
          const page = await pdf.getPage(pageNumber);
          const text = await page.getTextContent();
          pages.push(text.items.map((item) => ('str' in item ? item.str : '')).join(' '));
        }
        extractedText = pages.join('\n').trim();
        if (!extractedText) throw new Error('No readable text in PDF');
      } catch (error) {
        console.error('PDF extraction error:', error);
        throw new Error(`فشل استخراج النص: ${getErrorMessage(error)}`);
      }

      try {
        const { error: insertError } = await supabase
          .from('documents')
          .insert({
            id: crypto.randomUUID(),
            user_id: userId,
            title: file.name,
            extracted_text: extractedText,
            created_at: new Date().toISOString(),
          });
        if (insertError) throw insertError;
      } catch (error) {
        console.error('Supabase insert error:', error);
        throw new Error(`فشل حفظ المنهج: ${getErrorMessage(error)}`);
      }
      window.alert('تم رفع المنهج بنجاح!');
      window.location.reload();
    } catch (error) {
      console.error('Upload Error:', error);
      window.alert(`تعذر رفع المنهج: ${getErrorMessage(error)}`);
    } finally {
      setUploading(false);
    }
  };

  return <main className="screen" dir="rtl">
    <ScreenHeader />
    <div className="page-wrap library-page">
      <div className="eyebrow">مساحة تعلّمك</div>
      <h1 className="page-title">مرحباً بك في خوارزم</h1>
      <p className="welcome-copy">اختر مادة وابدأ رحلة تعلّم جديدة.</p>
      <input ref={fileInput} className="hidden-file-input" type="file" accept=".pdf,application/pdf" onChange={uploadPdf} />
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
            <button className="subject-edit" type="button" aria-label="تعديل اسم المادة" onClick={() => window.alert('تعديل اسم المادة سيتم إضافته قريباً')}>
              <Pencil size={14} />
            </button>
          </div>
        ))}
        <button className="subject-card add-subject-card" onClick={openPdfPicker} disabled={uploading}>
          <span className="subject-icon"><Plus size={22} /></span>
          <span className="subject-card-copy"><strong>{uploading ? 'جارٍ رفع الملف...' : 'إضافة مادة جديدة'}</strong><small>أضف منهجاً إلى مكتبتك</small></span>
        </button>
      </section>
    </div>
    <BottomNav />
  </main>;
}

function MapScreen() {
  const { subjectId } = useParams();
  const [subjectTitle, setSubjectTitle] = useState('');
  const navigate = useNavigate();
  const location = useLocation();
  useEffect(() => {
    let active = true;
    const loadSubject = async () => {
      if (!supabase || !subjectId) return;
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!authData.user) return;
      const { data, error } = await supabase
        .from('documents')
        .select('title')
        .eq('id', subjectId)
        .eq('user_id', authData.user.id)
        .maybeSingle();
      if (error) throw error;
      if (active) setSubjectTitle(data?.title ?? '');
    };
    loadSubject().catch((error) => console.error(error));
    return () => { active = false; };
  }, [subjectId]);
  return <main className="screen" dir="rtl">
    <ScreenHeader />
    <div className="page-wrap">
      <div className="welcome-row">
        <div><div className="eyebrow">مكتبتك التعليمية</div><h1 className="page-title">مسار {subjectTitle || 'المادة'}</h1><p className="welcome-copy">تابع دروسك خطوة بخطوة.</p></div>
      </div>
      <section className="journey-card" aria-label={`مسار مادة ${subjectTitle || 'المادة'}`}>
        <div className="journey-head">
          <div><strong>رحلتي التعليمية</strong><span>المسار الأول · {subjectTitle || 'المادة'}</span></div>
          <div className="progress-ring" aria-label="٣٧ بالمئة مكتمل"><b>٣٧٪</b></div>
        </div>
        <div className="map-landscape">
          <i className="island-leaf leaf-one" /><i className="island-leaf leaf-two" />
          <svg className="map-path" viewBox="0 0 360 400" preserveAspectRatio="none" aria-hidden="true">
            <path className="path-edge" d="M92 340 C80 292 198 302 238 257 C280 209 139 208 114 166 C87 120 215 121 235 84 C251 54 178 34 126 16" />
            <path d="M92 340 C80 292 198 302 238 257 C280 209 139 208 114 166 C87 120 215 121 235 84 C251 54 178 34 126 16" />
          </svg>
          {lessonData.map(({ title, time, position }, index) => (
            <div key={title}>
              <button className={`map-node map-position-${position} ${index === 0 ? 'done' : 'current'}`} onClick={() => navigate('/reels', { state: { from: location.pathname } })} aria-label={`فتح ${title}`}>
                <BookOpen />
              </button>
              <div className={`node-label map-label-${position}`}>{title}<small>{time}</small></div>
            </div>
          ))}
          <div className="add-lesson-node">
            <button className="map-node map-position-add add-node" onClick={() => window.alert('قريباً: إضافة درس جديد')} aria-label="إضافة درس جديد"><Plus /></button>
            <div className="node-label map-label-add">إضافة درس</div>
          </div>
        </div>
      </section>
    </div>
    <BottomNav />
  </main>;
}

function ReelsScreen() {
  const [liked, setLiked] = useState(false);
  const [saved, setSaved] = useState(false);
  const [playing, setPlaying] = useState(true);
  const navigate = useNavigate();
  const location = useLocation();
  const returnTo = (location.state as { from?: string } | null)?.from ?? '/map/math';
  return <main className="reels-screen" dir="rtl">
    <div className="reel-art" aria-hidden="true"><div className="reel-orbit" /><div className="reel-core" /></div>
    <div className="reel-top"><button className="icon-button" aria-label="الصوت"><Volume2 size={19} /></button><div className="brand"><img src={logo} alt="" className="brand-mark" /><span className="brand-name">لحظة تعلّم</span></div></div>
    <button className="reel-close" aria-label="إغلاق والعودة للمسار" onClick={() => navigate(returnTo)}><X size={20} /></button>
    <button className="reel-center-play" aria-label={playing ? 'إيقاف المقطع' : 'تشغيل المقطع'} onClick={() => setPlaying(!playing)}>{playing ? null : <Play size={23} fill="currentColor" />}</button>
    <aside className="reel-actions">
      <button className={`reel-action ${liked ? 'selected' : ''}`} onClick={() => setLiked(!liked)} aria-label={liked ? 'إزالة الإعجاب' : 'إعجاب'}><Heart fill={liked ? 'currentColor' : 'none'} /><span>{liked ? '١٫٣ ألف' : '١٫٢ ألف'}</span></button>
      <button className={`reel-action ${saved ? 'selected' : ''}`} onClick={() => setSaved(!saved)} aria-label={saved ? 'إزالة من المحفوظات' : 'حفظ المقطع'}><Bookmark fill={saved ? 'currentColor' : 'none'} /><span>{saved ? 'تم الحفظ' : 'حفظ'}</span></button>
      <button className="reel-action" onClick={() => setPlaying(!playing)} aria-label="تشغيل المقطع"><Volume2 /><span>الصوت</span></button>
    </aside>
    <div className="reel-content"><span className="reel-tag">علوم · ٤٥ ثانية</span><h1>لماذا تضيء النجوم؟</h1><p>في قلب كل نجم، حكاية طاقة تبدأ من ذرات صغيرة… اكتشفي كيف يولد الضوء.</p><div style={{ marginTop: 12, fontSize: 11, color: '#e6dfce' }}>خوارزم للعلوم · #فضول_علمي</div></div>
    <div className="reel-progress" aria-label="تقدم المقطع"><span /></div>
  </main>;
}

function TutorScreen() {
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([
    { role: 'assistant', text: 'مرحباً سارة، أنا هنا لأساعدك على الفهم. ما الموضوع الذي يشغل بالك اليوم؟', time: '١٠:٣٢ ص' },
    { role: 'user', text: 'ما الفرق بين الخلية النباتية والخلية الحيوانية؟', time: '١٠:٣٣ ص' },
    { role: 'assistant', text: 'سؤال جميل! تخيّلي أن الخلية مدينة صغيرة. الخلية النباتية لها جدار قوي يحيط بها، مثل سور المدينة، وفيها بلاستيدات خضراء تساعدها على صنع غذائها من ضوء الشمس. أما الخلية الحيوانية فلا جدار لها ولا بلاستيدات.', time: '١٠:٣٣ ص' },
  ]);
  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => { scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' }); }, [messages]);
  const sendMessage = (text: string) => {
    const clean = text.trim();
    if (!clean) return;
    const now = new Date().toLocaleTimeString('ar', { hour: 'numeric', minute: '2-digit' });
    setMessages((current) => [...current, { role: 'user', text: clean, time: now }]);
    setInput('');
    window.setTimeout(() => setMessages((current) => [...current, { role: 'assistant', text: 'خلّينا نفكّر فيها معاً، خطوة خطوة. هل يمكنك أن تخبريني أي جزء تريدين أن نبدأ به؟', time: now }]), 550);
  };
  const submit = (event: FormEvent<HTMLFormElement>) => { event.preventDefault(); sendMessage(input); };
  return <main className="tutor-page" dir="rtl">
    <header className="tutor-header">
      <div className="tutor-avatar"><Sparkles size={22} /></div>
      <div><h1>المعلّم الذكي</h1><p>رفيقك في رحلة التعلّم</p></div><span className="online-dot" title="متاح الآن" />
      <button className="icon-button" aria-label="خيارات المحادثة"><MoreHorizontal size={20} /></button>
    </header>
    <div className="chat-scroll" ref={scrollRef}>
      <div className="chat-date">اليوم</div>
      {messages.map((message, index) => <div className={`chat-row ${message.role === 'user' ? 'user' : ''}`} key={`${index}-${message.time}`}>
        <div className="chat-mini-avatar">{message.role === 'user' ? 'س' : <Sparkles size={14} />}</div>
        <div className="chat-bubble">{message.text}<span className="chat-time">{message.time}</span></div>
      </div>)}
    </div>
    <div className="quick-prompts">
      {['اشرحها ببساطة', 'أعطني مثالاً', 'اختبرني بسؤال'].map((prompt) => <button key={prompt} onClick={() => sendMessage(prompt)}>{prompt}</button>)}
    </div>
    <form className="chat-compose" onSubmit={submit}>
      <input value={input} onChange={(event) => setInput(event.target.value)} aria-label="اكتبي سؤالك" placeholder="اكتبي سؤالك هنا..." />
      <button className="send-button" type="submit" aria-label="إرسال السؤال"><Send size={18} /></button>
    </form>
    <BottomNav />
  </main>;
}

function WhiteboardScreen() {
  const [notes, setNotes] = useState('');
  return <main className="screen" dir="rtl">
    <ScreenHeader showBell={false} />
    <div className="page-wrap whiteboard-page">
      <div className="eyebrow">مساحة أفكارك</div>
      <h1 className="page-title">السبورة</h1>
      <p className="welcome-copy">دوّن ملاحظاتك وأفكارك هنا.</p>
      <textarea className="whiteboard-notes" value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="اكتب ملاحظاتك هنا..." aria-label="ملاحظات السبورة" />
      <button className="whiteboard-save" onClick={() => window.alert('تم الحفظ بنجاح (تجريبي)')}>حفظ</button>
    </div>
    <BottomNav />
  </main>;
}

function ProfileScreen() {
  const [profileName, setProfileName] = useState('');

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
      window.alert('تعذر تحديث الاسم. حاول مرة أخرى.');
    }
  };

  return <main className="screen" dir="rtl">
    <ScreenHeader showBell={false} />
    <div className="page-wrap"><div className="eyebrow">مساحتي</div><h1 className="page-title">ملفي الشخصي</h1></div>
    <section className="profile-hero">
      <span className="level-chip">المستوى ٥ · مستكشفة</span>
      <div className="profile-main"><div className="profile-avatar">{profileName.slice(0, 1) || '؟'}</div><div><div className="profile-name-row"><h1>{profileName || 'المستخدم'}</h1><button className="profile-edit-button" type="button" aria-label="تعديل الاسم" onClick={editProfileName}><Pencil size={14} /></button></div><p>تنمو بالمعرفة كل يوم</p></div></div>
      <div className="profile-stats">
        <div className="profile-stat"><strong>١٢</strong><span>درساً مكتملاً</span></div>
        <div className="profile-stat"><strong>٤</strong><span>أيام متتالية</span></div>
        <div className="profile-stat"><strong>٣٨٠</strong><span>نقطة نمو</span></div>
      </div>
    </section>
    <div className="section-head"><h2>نشاط هذا الأسبوع</h2><span>آخر ٧ أيام</span></div>
    <section className="weekly-card" aria-label="نشاط التعلم خلال الأسبوع">
      <div className="weekly-top"><strong>تعلّمتِ ٣ ساعات و٢٠ دقيقة</strong><span>+١٨٪ من الأسبوع الماضي</span></div>
      <div className="week-bars">
        {[['س', .44], ['ح', .75], ['ن', .53], ['ث', .9], ['ر', .38], ['خ', .65], ['ج', .23]].map(([day, height], index) => <div key={index} className={`week-day ${index === 5 ? 'today' : ''}`}><div className="bar-track"><div className="bar-fill" style={{ height: `${Number(height) * 100}%` }} /></div><span>{day}</span></div>)}
      </div>
    </section>
    <div className="section-head"><h2>رحلة تقدّمي</h2><span>عرض المسار</span></div>
    <div className="progress-list">
      <div className="progress-item"><div className="progress-icon"><BookOpen size={20} /></div><div className="progress-copy"><strong>العلوم</strong><small>٤ من ١٠ دروس</small></div><span className="progress-value">٤٠٪</span></div>
      <div className="progress-item"><div className="progress-icon"><Atom size={20} /></div><div className="progress-copy"><strong>الرياضيات</strong><small>٦ من ١٢ درساً</small></div><span className="progress-value">٥٠٪</span></div>
      <div className="progress-item"><div className="progress-icon"><Award size={20} /></div><div className="progress-copy"><strong>إنجازاتي</strong><small>حصلتِ على ٣ شارات</small></div><span className="progress-value">٣ شارات</span></div>
    </div>
    <p className="profile-footnote">كل خطوة تعلّم هي بذرة لمستقبل أجمل.</p>
    <BottomNav />
  </main>;
}

function AuthScreen() {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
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
    } catch {
      setError(mode === 'login' ? 'تعذر تسجيل الدخول. تحقق من البريد وكلمة المرور.' : 'تعذر إنشاء الحساب. تحقق من البيانات وحاول مجدداً.');
    } finally {
      setBusy(false);
    }
  };

  return <main className="auth-screen" dir="rtl">
    <section className="auth-card">
      <div className="brand">
        <img src={logo} alt="شعار خوارزم" className="brand-mark" />
        <div><div className="brand-name">خوارزم</div><div className="brand-sub">نتعلّم وننمو</div></div>
      </div>
      <h1>{mode === 'login' ? 'مرحباً بعودتك' : 'إنشاء حساب جديد'}</h1>
      <p className="welcome-copy">سجّل الدخول لمتابعة مكتبتك التعليمية.</p>
      <form className="auth-form" onSubmit={submit}>
        <label htmlFor="auth-email">البريد الإلكتروني</label>
        <input id="auth-email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
        <label htmlFor="auth-password">كلمة المرور</label>
        <input id="auth-password" type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minLength={6} required value={password} onChange={(event) => setPassword(event.target.value)} />
        {error && <p className="auth-error" role="alert">{error}</p>}
        {message && <p className="auth-message" role="status">{message}</p>}
        <button className="auth-submit" type="submit" disabled={busy}>{busy ? 'جارٍ المعالجة...' : mode === 'login' ? 'تسجيل الدخول' : 'إنشاء الحساب'}</button>
      </form>
      <button className="auth-toggle" type="button" onClick={() => { setMode(mode === 'login' ? 'signup' : 'login'); setError(''); setMessage(''); }}>
        {mode === 'login' ? 'ليس لديك حساب؟ إنشاء حساب' : 'لديك حساب؟ تسجيل الدخول'}
      </button>
    </section>
  </main>;
}

function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);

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

  if (!authReady) return <main className="auth-screen" dir="rtl"><section className="auth-card">جارٍ التحقق من الحساب...</section></main>;
  if (!session) return <AuthScreen />;

  return <BrowserRouter>
    <div className="app-shell">
      <Routes>
        <Route path="/" element={<LibraryScreen />} />
        <Route path="/map/:subjectId" element={<MapScreen />} />
        <Route path="/reels" element={<ReelsScreen />} />
        <Route path="/tutor" element={<TutorScreen />} />
        <Route path="/whiteboard" element={<WhiteboardScreen />} />
        <Route path="/profile" element={<ProfileScreen />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </div>
  </BrowserRouter>;
}

export default App;
