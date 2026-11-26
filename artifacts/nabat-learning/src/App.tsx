import { useEffect, useRef, useState, type FormEvent } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import {
  ArrowLeft, Atom, Award, BookOpen, Bookmark,
  Check, ChevronLeft, CircleHelp, Flame, FlaskConical, GraduationCap,
  Heart, Home, Leaf, LockKeyhole, Map, MoreHorizontal, Play,
  Send, Sparkles, Trophy, Volume2, X, Zap, type LucideIcon,
} from 'lucide-react';
import logo from '../../../attached_assets/IMG-20261125-WA0032_1795724578061.jpg';

type ChatMessage = { role: 'assistant' | 'user'; text: string; time: string };

const navigation: { label: string; route: string; icon: LucideIcon; key: string }[] = [
  { label: 'الرئيسية', route: '/', icon: Home, key: 'home' },
  { label: 'المسار', route: '/', icon: Map, key: 'map' },
  { label: 'مقاطع', route: '/reels', icon: Play, key: 'reels' },
  { label: 'المعلّم الذكي', route: '/tutor', icon: Sparkles, key: 'tutor' },
  { label: 'ملفي', route: '/profile', icon: GraduationCap, key: 'profile' },
];

const lessonData = [
  { title: 'مدخل إلى العلوم', detail: 'تعرّف على طريقة طرح الأسئلة العلمية', icon: Leaf, state: 'done', time: '٨ دقائق', position: '1' },
  { title: 'رحلة داخل الخلية', detail: 'اكتشف أجزاء الخلية ووظائفها', icon: Atom, state: 'current', time: '١٢ دقيقة', position: '2' },
  { title: 'الطاقة من حولنا', detail: 'أشكال الطاقة وتحولاتها', icon: Zap, state: 'done', time: '١٠ دقائق', position: '3' },
  { title: 'مختبر الطبيعة', detail: 'تجارب بسيطة من عالم النباتات', icon: FlaskConical, state: 'locked', time: '١٥ دقيقة', position: '4' },
  { title: 'اختبار الوحدة', detail: 'راجع ما تعلمته في هذه الوحدة', icon: Trophy, state: 'locked', time: '٥ أسئلة', position: '5' },
];

function Brand() {
  return <div className="brand">
    <img src={logo} alt="شعار نَبَات" className="brand-mark" />
    <div><div className="brand-name">نَبَات</div><div className="brand-sub">نتعلّم وننمو</div></div>
  </div>;
}

function BottomNav() {
  const location = useLocation();
  const [mapTab, setMapTab] = useState<'home' | 'map'>('home');
  const active = location.pathname === '/' ? mapTab : location.pathname.slice(1);
  useEffect(() => {
    if (location.pathname !== '/') setMapTab('home');
  }, [location.pathname]);
  return <nav className="bottom-nav" aria-label="التنقل الرئيسي" dir="rtl">
    {navigation.map(({ label, route, icon: Icon, key }) => (
      <Link
        key={key}
        to={route}
        onClick={() => key === 'home' || key === 'map' ? setMapTab(key) : undefined}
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

function MapScreen() {
  const [course, setCourse] = useState('العلوم');
  const [selected, setSelected] = useState<(typeof lessonData)[number] | null>(null);
  return <main className="screen" dir="rtl">
    <ScreenHeader />
    <div className="page-wrap">
      <div className="welcome-row">
        <div><div className="eyebrow">الأحد، ٢٦ مايو</div><h1 className="page-title">أهلاً يا سارة</h1><p className="welcome-copy">خطوة صغيرة اليوم، نمو كبير غداً.</p></div>
        <div className="streak-pill"><Flame size={15} fill="currentColor" /> ٤ أيام</div>
      </div>
      <div className="course-strip" role="tablist" aria-label="المواد">
        {['العلوم', 'الرياضيات', 'اللغة العربية', 'الإنجليزية'].map((item) =>
          <button key={item} className={`course-chip ${course === item ? 'active' : ''}`} onClick={() => setCourse(item)} role="tab" aria-selected={course === item}>{item}</button>
        )}
      </div>
      <section className="journey-card" aria-label={`مسار مادة ${course}`}>
        <div className="journey-head">
          <div><strong>رحلتي التعليمية</strong><span>الوحدة الأولى · {course}</span></div>
          <div className="progress-ring" aria-label="٣٧ بالمئة مكتمل"><b>٣٧٪</b></div>
        </div>
        <div className="map-landscape">
          <i className="island-leaf leaf-one" /><i className="island-leaf leaf-two" />
          <svg className="map-path" viewBox="0 0 360 400" preserveAspectRatio="none" aria-hidden="true">
            <path className="path-edge" d="M92 340 C80 292 198 302 238 257 C280 209 139 208 114 166 C87 120 215 121 235 84 C251 54 178 34 126 16" />
            <path d="M92 340 C80 292 198 302 238 257 C280 209 139 208 114 166 C87 120 215 121 235 84 C251 54 178 34 126 16" />
          </svg>
          {lessonData.map(({ title, detail, icon: Icon, state, time, position }) => (
            <div key={title}>
              <button className={`map-node map-position-${position} ${state}`} onClick={() => setSelected({ title, detail, icon: Icon, state, time, position })} aria-label={`درس: ${title}`}>
                {state === 'done' ? <Check /> : state === 'locked' ? <LockKeyhole /> : <Icon />}
              </button>
              <div className={`node-label map-label-${position}`}>{title}<small>{state === 'done' ? 'أُنجزت' : state === 'locked' ? 'درس قادم' : `ابدأ الآن · ${time}`}</small></div>
            </div>
          ))}
        </div>
      </section>
      <button className="continue-card" onClick={() => setSelected(lessonData[1])} dir="rtl">
        <span className="continue-icon"><BookOpen size={21} /></span>
        <span className="continue-info"><strong>تابعي من حيث وصلتِ</strong><span>رحلة داخل الخلية · ١٢ دقيقة</span></span>
        <span className="continue-arrow"><ChevronLeft size={19} /></span>
      </button>
    </div>
    {selected && <div className="modal-backdrop" role="presentation" onClick={() => setSelected(null)}>
      <section className="lesson-modal" role="dialog" aria-modal="true" aria-label={selected.title} onClick={(event) => event.stopPropagation()} dir="rtl">
        <button className="modal-close" onClick={() => setSelected(null)} aria-label="إغلاق"><X size={18} /></button>
        <div className="modal-symbol"><selected.icon size={24} /></div>
        <div className="eyebrow">{selected.state === 'done' ? 'أحسنتِ، أنجزتِ هذا الدرس' : selected.state === 'locked' ? 'يفتح بعد إكمال الدرس السابق' : 'الخطوة التالية في رحلتك'}</div>
        <h2>{selected.title}</h2><p>{selected.detail}</p>
        <button className="modal-primary" onClick={() => setSelected(null)} disabled={selected.state === 'locked'}>{selected.state === 'locked' ? 'غير متاح الآن' : selected.state === 'done' ? 'مراجعة الدرس' : 'ابدئي التعلّم'}<ArrowLeft size={17} /></button>
      </section>
    </div>}
    <BottomNav />
  </main>;
}

function ReelsScreen() {
  const [liked, setLiked] = useState(false);
  const [saved, setSaved] = useState(false);
  const [playing, setPlaying] = useState(true);
  return <main className="reels-screen" dir="rtl">
    <div className="reel-art" aria-hidden="true"><div className="reel-orbit" /><div className="reel-core" /></div>
    <div className="reel-top"><button className="icon-button" aria-label="الصوت"><Volume2 size={19} /></button><div className="brand"><img src={logo} alt="" className="brand-mark" /><span className="brand-name">لحظة تعلّم</span></div></div>
    <button className="reel-center-play" aria-label={playing ? 'إيقاف المقطع' : 'تشغيل المقطع'} onClick={() => setPlaying(!playing)}>{playing ? null : <Play size={23} fill="currentColor" />}</button>
    <aside className="reel-actions">
      <button className={`reel-action ${liked ? 'selected' : ''}`} onClick={() => setLiked(!liked)} aria-label={liked ? 'إزالة الإعجاب' : 'إعجاب'}><Heart fill={liked ? 'currentColor' : 'none'} /><span>{liked ? '١٫٣ ألف' : '١٫٢ ألف'}</span></button>
      <button className={`reel-action ${saved ? 'selected' : ''}`} onClick={() => setSaved(!saved)} aria-label={saved ? 'إزالة من المحفوظات' : 'حفظ المقطع'}><Bookmark fill={saved ? 'currentColor' : 'none'} /><span>{saved ? 'تم الحفظ' : 'حفظ'}</span></button>
      <button className="reel-action" onClick={() => setPlaying(!playing)} aria-label="تشغيل المقطع"><Volume2 /><span>الصوت</span></button>
    </aside>
    <div className="reel-content"><span className="reel-tag">علوم · ٤٥ ثانية</span><h1>لماذا تضيء النجوم؟</h1><p>في قلب كل نجم، حكاية طاقة تبدأ من ذرات صغيرة… اكتشفي كيف يولد الضوء.</p><div style={{ marginTop: 12, fontSize: 11, color: '#e6dfce' }}>نَبَات للعلوم · #فضول_علمي</div></div>
    <div className="reel-progress" aria-label="تقدم المقطع"><span /></div>
    <BottomNav />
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

function ProfileScreen() {
  return <main className="screen" dir="rtl">
    <ScreenHeader showBell={false} />
    <div className="page-wrap"><div className="eyebrow">مساحتي</div><h1 className="page-title">ملفي الشخصي</h1></div>
    <section className="profile-hero">
      <span className="level-chip">المستوى ٥ · مستكشفة</span>
      <div className="profile-main"><div className="profile-avatar">س</div><div><h1>سارة أحمد</h1><p>تنمو بالمعرفة كل يوم</p></div></div>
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

function App() {
  return <BrowserRouter>
    <div className="app-shell">
      <Routes>
        <Route path="/" element={<MapScreen />} />
        <Route path="/reels" element={<ReelsScreen />} />
        <Route path="/tutor" element={<TutorScreen />} />
        <Route path="/profile" element={<ProfileScreen />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </div>
  </BrowserRouter>;
}

export default App;
