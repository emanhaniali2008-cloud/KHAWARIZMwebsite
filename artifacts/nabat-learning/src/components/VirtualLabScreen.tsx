import { Component, lazy, Suspense, useEffect, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { ArrowLeft, Battery, CircuitBoard, Cpu, FlaskConical, HardDrive, Keyboard, Lightbulb, MemoryStick, Scissors, Sparkles, Wrench, X } from 'lucide-react';
import { supabase } from '../lib/supabase.js';
import './VirtualLabScreen.css';

type Subject = { id: string; title: string };
const MODEL_LIBRARY = {
  cpu: 'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Models/master/2.0/BoomBox/glTF-Binary/BoomBox.glb',
  heart: 'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Models/master/2.0/Duck/glTF-Binary/Duck.glb',
  engine: 'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Models/master/2.0/Avocado/glTF-Binary/Avocado.glb',
  default: 'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Models/master/2.0/Box/glTF-Binary/Box.glb',
} as const;

type ModelKeyword = keyof typeof MODEL_LIBRARY;
const AI_CATEGORIES = ['medical', 'engineering', 'computer_science', 'chemistry', 'physics', 'biology', 'astronomy', 'general'] as const;
type AICategory = typeof AI_CATEGORIES[number];
const isAICategory = (value: unknown): value is AICategory =>
  typeof value === 'string' && AI_CATEGORIES.some((category) => category === value);
const isModelKeyword = (value: unknown): value is ModelKeyword =>
  typeof value === 'string' && Object.prototype.hasOwnProperty.call(MODEL_LIBRARY, value);
const getModelKeyword = (category: AICategory): ModelKeyword =>
  category === 'medical' ? 'heart' : category === 'engineering' ? 'engine' : category === 'computer_science' ? 'cpu' : 'default';

function FallbackBox() {
  return (
    <mesh>
      <boxGeometry args={[2, 2, 2]} />
      <meshStandardMaterial color="#173F35" />
    </mesh>
  );
}

class ModelErrorBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { hasError: boolean }> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    return this.state.hasError ? this.props.fallback : this.props.children;
  }
}

const LazyLabCanvas = lazy(async () => {
  const [{ Canvas }, { OrbitControls, useGLTF }] = await Promise.all([
    import('@react-three/fiber'),
    import('@react-three/drei'),
  ]);
  function LibraryModel({ keyword }: { keyword: ModelKeyword }) {
    const { scene } = useGLTF(MODEL_LIBRARY[keyword], true, true, (loader) => {
      loader.setCrossOrigin('anonymous');
    });
    return <primitive object={scene} scale={2} />;
  }
  return {
    default: function LabCanvas({ keyword }: { keyword: ModelKeyword }) {
      return (
        <Canvas
          dpr={[1, 1.5]}
          camera={{ position: [0, 0, 5], fov: 50 }}
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
        >
          <ambientLight intensity={1.2} />
          <directionalLight position={[10, 10, 10]} intensity={2} />
          <ModelErrorBoundary fallback={<FallbackBox />}>
            <Suspense fallback={<FallbackBox />}>
              <LibraryModel keyword={keyword} />
            </Suspense>
          </ModelErrorBoundary>
          <OrbitControls autoRotate enableZoom enablePan />
        </Canvas>
      );
    },
  };
});

type VirtualLabScreenProps = {
  onSimulationSuccess: (message: string) => void;
};

const getToolIcon = (title: string) => {
  const normalized = title.toLowerCase();
  if (normalized.includes('حاسوب') || normalized.includes('كمبيوتر') || normalized.includes('keyboard') || normalized.includes('لوحة مفاتيح')) return Keyboard;
  if (normalized.includes('لوحة الأم') || normalized.includes('motherboard')) return CircuitBoard;
  if (normalized.includes('المعالجة') || normalized.includes('cpu')) return Cpu;
  if (normalized.includes('ذاكرة') || normalized.includes('memory')) return MemoryStick;
  if (normalized.includes('قرص') || normalized.includes('hard drive')) return HardDrive;
  if (title.includes('بطارية')) return Battery;
  if (title.includes('مفك') || title.includes('مفتاح')) return Wrench;
  if (title.includes('مشرط')) return Scissors;
  return FlaskConical;
};

export default function VirtualLabScreen({ onSimulationSuccess }: VirtualLabScreenProps) {
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState('');
  const [phase, setPhase] = useState<'subjects' | 'topic' | 'workbench'>('subjects');
  const [selectedSubject, setSelectedSubject] = useState<Subject | null>(null);
  const [topic, setTopic] = useState('');
  const [dynamicTools, setDynamicTools] = useState<string[]>([]);
  const [toolsLoading, setToolsLoading] = useState(false);
  const [toolsError, setToolsError] = useState('');
  const [modelKeyword, setModelKeyword] = useState<ModelKeyword>('default');
  const [selectedTool, setSelectedTool] = useState<string | null>(null);
  const selectedSubjectId = selectedSubject?.id;

  useEffect(() => {
    let active = true;
    const loadSubjects = async () => {
      setLoading(true);
      setFetchError('');
      if (!supabase) throw new Error('اتصال المكتبة غير متاح حالياً.');
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!authData.user) {
        if (active) setSubjects([]);
        return;
      }
      const { data, error } = await supabase
        .from('documents')
        .select('id,title')
        .eq('user_id', authData.user.id)
        .is('subject_id', null)
        .order('created_at', { ascending: false });
      if (error) throw error;
      if (active) setSubjects((data ?? []).map((row) => ({
        id: String(row.id),
        title: row.title || 'مادة بلا عنوان',
      })));
    };
    loadSubjects()
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : 'حدث خطأ غير متوقع.';
        if (active) setFetchError(`تعذر تحميل المواد: ${message}`);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!selectedSubjectId) return;
    let active = true;
    const loadDynamicTools = async () => {
      setToolsLoading(true);
      setToolsError('');
      setDynamicTools([]);
      setModelKeyword('default');
      try {
        if (!supabase) throw new Error('اتصال المكتبة غير متاح حالياً.');
        const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
        if (sessionError) throw sessionError;
        if (!sessionData.session) throw new Error('تسجيل الدخول مطلوب.');
        const { data: document, error: documentError } = await supabase
          .from('documents')
          .select('extracted_text')
          .eq('id', selectedSubjectId)
          .eq('user_id', sessionData.session.user.id)
          .maybeSingle();
        if (documentError) throw documentError;
        const lessonText = document?.extracted_text?.trim() ?? '';
        if (!lessonText) throw new Error('لا يوجد نص تعليمي لتجهيز أدوات المختبر.');

        const response = await fetch('/api/learning/lab-tools', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${sessionData.session.access_token}`,
          },
          body: JSON.stringify({ lesson_text: lessonText }),
        });
        const payload = await response.json() as unknown;
        const payloadRecord = payload && typeof payload === 'object' && !Array.isArray(payload)
          ? payload as Record<string, unknown>
          : {};
        if (!response.ok) {
          throw new Error(typeof payloadRecord.error === 'string' ? payloadRecord.error : 'تعذر تجهيز أدوات المختبر.');
        }
        const toolsResult = Array.isArray(payload) ? payload : payloadRecord.tools;
        const category = payloadRecord.category;
        const responseKeyword = payloadRecord.keyword;
        const generatedTools = Array.isArray(toolsResult)
          ? toolsResult.map((tool) => typeof tool === 'string' ? tool.trim() : '')
          : [];
        if (
          generatedTools.length !== 4 ||
          generatedTools.some((tool) => !tool) ||
          new Set(generatedTools).size !== 4 ||
          (!isAICategory(category) && !isModelKeyword(responseKeyword))
        ) throw new Error('لم يتم استلام أدوات أو فئة نموذج صالحة.');
        if (active) {
          setDynamicTools(generatedTools);
          setModelKeyword(isModelKeyword(responseKeyword) ? responseKeyword : getModelKeyword(category as AICategory));
        }
      } catch (error) {
        if (active) {
          setDynamicTools([]);
          setModelKeyword('default');
          setToolsError(error instanceof Error ? error.message : 'تعذر تجهيز أدوات المختبر.');
        }
      } finally {
        if (active) setToolsLoading(false);
      }
    };
    void loadDynamicTools();
    return () => { active = false; };
  }, [selectedSubjectId]);

  const beginTopic = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (selectedSubject && topic.trim() && !toolsLoading) setPhase('workbench');
  };

  if (phase === 'workbench') {
    return (
      <main
        className="virtual-lab"
        dir="rtl"
        style={{
          position: 'relative',
          width: '100%',
          maxWidth: 'none',
          height: 'calc(100dvh - 80px)',
          minHeight: 320,
          margin: 0,
          padding: 0,
          overflow: 'hidden',
          background: '#1a1a1a',
        }}
      >
        <ModelErrorBoundary key={modelKeyword} fallback={null}>
          <Suspense fallback={null}>
            <LazyLabCanvas keyword={modelKeyword} />
          </Suspense>
        </ModelErrorBoundary>
        <header
          style={{
            position: 'absolute',
            zIndex: 2,
            top: 16,
            left: 16,
            right: 16,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: 12,
            border: '1px solid rgba(245,240,230,.18)',
            borderRadius: 18,
            color: '#F5F0E6',
            background: 'rgba(14,22,20,.72)',
            backdropFilter: 'blur(12px)',
          }}
        >
          <button
            type="button"
            onClick={() => { setPhase('topic'); setSelectedTool(null); }}
            aria-label="العودة إلى إعداد المختبر"
            style={{ display: 'grid', placeItems: 'center', width: 42, height: 42, border: 0, borderRadius: '50%', color: '#F5F0E6', background: 'rgba(255,255,255,.12)', cursor: 'pointer' }}
          >
            <X size={20} />
          </button>
          <div style={{ position: 'absolute', left: '50%', transform: 'translateX(-50%)', textAlign: 'center', pointerEvents: 'none' }}>
            <h1 style={{ margin: 0, color: '#F5F0E6', fontSize: 18 }}>المختبر الافتراضي</h1>
            <span style={{ color: 'rgba(245,240,230,.72)', fontSize: 12 }}>{selectedSubject?.title} · {topic}</span>
          </div>
          <button
            type="button"
            onClick={() => onSimulationSuccess('أحسنت! لقد ركبت التجربة بنجاح')}
            style={{ border: 0, borderRadius: 14, padding: '10px 14px', color: '#173F35', background: '#D6A84F', fontWeight: 700, cursor: 'pointer' }}
          >
            تشغيل
          </button>
        </header>
        <footer
          style={{
            position: 'absolute',
            zIndex: 2,
            bottom: 'max(16px, env(safe-area-inset-bottom))',
            left: '50%',
            transform: 'translateX(-50%)',
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'center',
            gap: 8,
            width: 'min(720px, calc(100% - 24px))',
            padding: 12,
            border: '1px solid rgba(245,240,230,.16)',
            borderRadius: 22,
            color: '#F5F0E6',
            background: 'rgba(14,22,20,.78)',
            backdropFilter: 'blur(14px)',
          }}
        >
          {toolsLoading && <div role="status" style={{ width: '100%', textAlign: 'center', fontSize: 13 }}>جارٍ تجهيز الأدوات...</div>}
          {toolsError && <div role="alert" style={{ width: '100%', textAlign: 'center', color: '#FFD1DC', fontSize: 13 }}>{toolsError}</div>}
          {dynamicTools.map((tool, index) => {
            const Icon = getToolIcon(tool);
            const isSelected = selectedTool === tool;
            return (
              <button
                type="button"
                key={`${tool}-${index}`}
                onClick={() => setSelectedTool((current) => current === tool ? null : tool)}
                aria-pressed={isSelected}
                style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, minWidth: 62, padding: 4, border: 0, color: '#F5F0E6', background: 'transparent', cursor: 'pointer' }}
              >
                <span style={{ display: 'grid', placeItems: 'center', width: 48, height: 48, border: isSelected ? '2px solid #D6A84F' : '1px solid rgba(245,240,230,.25)', borderRadius: '50%', color: '#173F35', background: '#F5F0E6' }}>
                  <Icon size={22} strokeWidth={1.8} />
                </span>
                <span style={{ maxWidth: 76, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 12 }}>{tool}</span>
              </button>
            );
          })}
        </footer>
      </main>
    );
  }

  return (
    <main className="virtual-lab" dir="rtl">
      <header className="vlab-header">
        <div className="vlab-brand-mark" aria-hidden="true"><Sparkles size={20} /></div>
        <div className="vlab-header-copy">
          <span className="vlab-kicker">مختبر خوارزم</span>
          <h1>التعلّم بالتجربة</h1>
        </div>
        <span className="vlab-step-label">
          {phase === 'subjects' ? '١ / ٣' : phase === 'topic' ? '٢ / ٣' : '٣ / ٣'}
        </span>
      </header>

      {phase === 'subjects' && (
        <section className="vlab-intro" aria-labelledby="subject-heading">
          <p className="vlab-overline">مساحة التجارب</p>
          <h2 id="subject-heading">اختر مادة من مكتبتك</h2>
          <p className="vlab-lede">ابدأ من أحد مستنداتك، ثم حوّل فكرة منه إلى تجربة صغيرة.</p>
          {loading ? (
            <div className="vlab-subject-grid" aria-label="جارٍ تحميل المواد">
              {[0, 1, 2].map((item) => <div className="vlab-skeleton" key={item} />)}
            </div>
          ) : fetchError ? (
            <div className="vlab-state vlab-error" role="alert">
              <span>{fetchError}</span>
              <button type="button" className="vlab-button vlab-button-secondary" onClick={() => window.location.reload()}>إعادة المحاولة</button>
            </div>
          ) : subjects.length === 0 ? (
            <div className="vlab-state vlab-empty">
              <div className="vlab-empty-icon"><Battery size={25} /></div>
              <strong>مكتبتك تنتظر أول مادة</strong>
              <span>ارفع مستنداً دراسياً أولاً، وستجده هنا لتبدأ التجربة.</span>
            </div>
          ) : (
            <div className="vlab-subject-grid">
              {subjects.map((subject, index) => (
                <button
                  type="button"
                  key={subject.id}
                  className="vlab-subject-card"
                  onClick={() => { setSelectedSubject(subject); setPhase('topic'); }}
                >
                  <span className={`vlab-subject-number vlab-number-${index % 3}`}>{String(index + 1).padStart(2, '0')}</span>
                  <span className="vlab-subject-title">{subject.title}</span>
                  <span className="vlab-subject-action">اختر المادة <ArrowLeft size={15} /></span>
                </button>
              ))}
            </div>
          )}
        </section>
      )}

        {phase === 'topic' && (
        <section className="vlab-topic-panel" aria-labelledby="topic-heading">
          <button type="button" className="vlab-back" onClick={() => { setPhase('subjects'); setSelectedSubject(null); }}>
            <ArrowLeft size={16} /> العودة للمواد
          </button>
          <div className="vlab-topic-art" aria-hidden="true">
            <span className="vlab-orbit vlab-orbit-one" />
            <span className="vlab-orbit vlab-orbit-two" />
            <div className="vlab-topic-bulb"><Lightbulb size={34} strokeWidth={1.5} /></div>
          </div>
          <p className="vlab-overline">مادة التجربة · {selectedSubject?.title}</p>
          <h2 id="topic-heading">ما هو الموضوع الذي تريد تجربته؟</h2>
          <p className="vlab-lede">اكتب فكرة من دراستك. سنجهّز لك طاولة لتجميعها بيدك.</p>
          <form className="vlab-topic-form" onSubmit={beginTopic}>
            <label htmlFor="vlab-topic">موضوع التجربة</label>
            <input
              id="vlab-topic"
              type="text"
              value={topic}
              onChange={(event) => setTopic(event.target.value)}
              placeholder="مثال: الدوائر الكهربائية"
              autoComplete="off"
              required
              maxLength={90}
            />
              <button type="submit" className="vlab-button vlab-button-primary" disabled={!topic.trim() || toolsLoading}>
                {toolsLoading ? 'جاري تجهيز أدوات المختبر...' : 'بدء'} <ArrowLeft size={17} />
            </button>
          </form>
        </section>
      )}

    </main>
  );
}
