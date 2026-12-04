import { Component, lazy, Suspense, useEffect, useState } from 'react';
import type { DragEvent, FormEvent, KeyboardEvent, ReactNode } from 'react';
import { ArrowLeft, Battery, Check, CircuitBoard, Cpu, FlaskConical, HardDrive, Keyboard, Lightbulb, MemoryStick, Move3D, RotateCcw, Scissors, Sparkles, Wrench, X } from 'lucide-react';
import { supabase } from '../lib/supabase.js';
import './VirtualLabScreen.css';

type Subject = { id: string; title: string };
type ToolKind = string;
type PlacedTool = { id: number; kind: string };
const MODEL_LIBRARY = {
  medical: 'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Models/master/2.0/Duck/glTF-Binary/Duck.glb',
  engineering: 'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Models/master/2.0/Avocado/glTF-Binary/Avocado.glb',
  computer_science: 'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Models/master/2.0/BoomBox/glTF-Binary/BoomBox.glb',
  default: 'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Models/master/2.0/Box/glTF-Binary/Box.glb',
} as const;

type ModelCategory = keyof typeof MODEL_LIBRARY;
const AI_CATEGORIES = ['medical', 'engineering', 'computer_science', 'chemistry', 'physics', 'biology', 'astronomy', 'general'] as const;
type AICategory = typeof AI_CATEGORIES[number];
const isAICategory = (value: unknown): value is AICategory =>
  typeof value === 'string' && AI_CATEGORIES.some((category) => category === value);
const getModelCategory = (category: AICategory): ModelCategory =>
  category === 'medical' || category === 'engineering' || category === 'computer_science' ? category : 'default';

const getCategorySearchQuery = (category: AICategory) => ({
  medical: 'heart',
  engineering: 'gear',
  computer_science: 'motherboard cpu',
  chemistry: 'flask',
  physics: 'atom',
  biology: 'cell',
  astronomy: 'planet',
  general: 'box',
})[category];

function findGlbUrl(value: unknown): string | null {
  if (typeof value === 'string') return /\.glb(?:[?#]|$)/i.test(value) ? value : null;
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findGlbUrl(item);
      if (found) return found;
    }
  } else if (value && typeof value === 'object') {
    for (const item of Object.values(value as Record<string, unknown>)) {
      const found = findGlbUrl(item);
      if (found) return found;
    }
  }
  return null;
}

async function fetch3DModel(query: string): Promise<string | null> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(`https://api.poly.pizza/v1.1/search?q=${encodeURIComponent(query)}`, {
      signal: controller.signal,
    });
    if (!response.ok) return null;
    return findGlbUrl(await response.json());
  } catch {
    return null;
  } finally {
    window.clearTimeout(timeout);
  }
}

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
  function LibraryModel({ url }: { url: string }) {
    const { scene } = useGLTF(url, true, true, (loader) => {
      loader.setCrossOrigin('anonymous');
    });
    return <primitive object={scene} scale={3} position={[0, -1, 0]} />;
  }
  return {
    default: function LabCanvas({ url }: { url: string }) {
      return (
        <Canvas dpr={[1, 1.5]} camera={{ position: [0, 0, 5], fov: 50 }}>
          <ambientLight intensity={1.2} />
          <directionalLight position={[4, 6, 5]} intensity={1.8} />
          <ModelErrorBoundary fallback={<FallbackBox />}>
            <Suspense fallback={<FallbackBox />}>
              <LibraryModel url={url} />
            </Suspense>
          </ModelErrorBoundary>
          <OrbitControls autoRotate />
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

const toolToneClass = (title: string) => {
  if (title.includes('بطارية')) return 'vlab-part-battery';
  if (title.includes('مفك') || title.includes('مفتاح')) return 'vlab-part-wrench';
  return '';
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
  const [modelUrl, setModelUrl] = useState<string>(MODEL_LIBRARY.default);
  const [selectedTool, setSelectedTool] = useState<string | null>(null);
  const [placedTools, setPlacedTools] = useState<PlacedTool[]>([]);
  const [draggingTool, setDraggingTool] = useState<string | null>(null);
  const [nextToolId, setNextToolId] = useState(1);
  const [viewportOpen, setViewportOpen] = useState(true);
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
      setModelUrl(MODEL_LIBRARY.default);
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
        const generatedTools = Array.isArray(toolsResult)
          ? toolsResult.map((tool) => typeof tool === 'string' ? tool.trim() : '')
          : [];
        if (
          generatedTools.length !== 4 ||
          generatedTools.some((tool) => !tool) ||
          new Set(generatedTools).size !== 4 ||
          !isAICategory(category)
        ) throw new Error('لم يتم استلام أدوات أو فئة نموذج صالحة.');
        if (active) {
          setDynamicTools(generatedTools);
          const fallbackUrl = MODEL_LIBRARY[getModelCategory(category)];
          setModelUrl(fallbackUrl);
          const requestedQuery = payloadRecord.search_query;
          const searchQuery = typeof requestedQuery === 'string' && requestedQuery.trim()
            ? requestedQuery.trim()
            : getCategorySearchQuery(category);
          void fetch3DModel(searchQuery).then((polyPizzaUrl) => {
            if (active && polyPizzaUrl) setModelUrl(polyPizzaUrl);
          });
        }
      } catch (error) {
        if (active) {
          setDynamicTools([]);
          setModelUrl(MODEL_LIBRARY.default);
          setToolsError(error instanceof Error ? error.message : 'تعذر تجهيز أدوات المختبر.');
        }
      } finally {
        if (active) setToolsLoading(false);
      }
    };
    void loadDynamicTools();
    return () => { active = false; };
  }, [selectedSubjectId]);

  const placeTool = (kind: ToolKind) => {
    setPlacedTools((current) => [...current, { id: nextToolId, kind }]);
    setNextToolId((current) => current + 1);
    setSelectedTool(null);
    setDraggingTool(null);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    const kind = event.dataTransfer.getData('text/virtual-lab-tool') as ToolKind || draggingTool;
    if (kind && dynamicTools.includes(kind)) placeTool(kind);
  };

  const handleWorkbenchKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (selectedTool) placeTool(selectedTool);
    }
  };

  const beginTopic = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (selectedSubject && topic.trim() && !toolsLoading) setPhase('workbench');
  };

  const resetWorkbench = () => {
    setPlacedTools([]);
    setSelectedTool(null);
  };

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

      {phase === 'workbench' && (
        <section className="vlab-workbench-screen" aria-labelledby="workbench-heading">
          <div className="vlab-workbench-heading">
            <div>
              <p className="vlab-overline">{selectedSubject?.title}</p>
              <h2 id="workbench-heading">{topic}</h2>
              <p>اسحب أدواتك إلى مساحة العمل، ثم أدر النموذج لاستكشافه.</p>
            </div>
            <button type="button" className="vlab-reset" onClick={resetWorkbench} aria-label="إعادة الأدوات إلى البداية" title="إعادة الترتيب" data-testid="button-reset-workbench">
              <RotateCcw size={17} />
            </button>
          </div>

          <div className="vlab-lab-layout">
            <aside className="vlab-parts-bin" aria-label="صندوق الأدوات">
                  <div className="vlab-bin-heading"><span>صندوق الأدوات</span><small>{dynamicTools.length} أدوات</small></div>
              <p className="vlab-bin-hint">اسحب الأداة أو اخترها للمساحة</p>
              {toolsLoading && <p className="vlab-bin-hint" role="status">جارٍ تجهيز الأدوات...</p>}
              {toolsError && <p className="vlab-bin-hint" role="alert">{toolsError}</p>}
              <div className="vlab-parts-list">
                {dynamicTools.map((tool, index) => {
                  const Icon = getToolIcon(tool);
                  const isPlaced = placedTools.some((placed) => placed.kind === tool);
                  return (
                    <button
                      type="button"
                      key={`${tool}-${index}`}
                      draggable
                      onDragStart={(event) => {
                        setDraggingTool(tool);
                        event.dataTransfer.effectAllowed = 'copy';
                        event.dataTransfer.setData('text/virtual-lab-tool', tool);
                      }}
                      onDragEnd={() => setDraggingTool(null)}
                      onClick={() => setSelectedTool((current) => current === tool ? null : tool)}
                      className={`vlab-part-card ${selectedTool === tool ? 'is-selected' : ''} ${isPlaced ? 'is-placed' : ''}`}
                      aria-pressed={selectedTool === tool}
                      data-testid={`tool-${index}`}
                    >
                      <span className={`vlab-part-icon ${toolToneClass(tool)}`}><Icon size={23} strokeWidth={1.8} /></span>
                      <span className="vlab-part-copy"><strong>{tool}</strong><small>{isPlaced ? 'موجودة في مساحة العمل' : `أداة ${index + 1}`}</small></span>
                      {isPlaced && <Check className="vlab-part-check" size={16} aria-label="تم وضعها" />}
                    </button>
                  );
                })}
              </div>
              <div className="vlab-bin-note"><span className="vlab-note-dot" />اختر الأدوات المناسبة للتجربة</div>
            </aside>

            <div className={`vlab-lab-bay ${viewportOpen ? 'has-floating-viewport' : 'viewport-is-closed'}`}>
              {viewportOpen ? (
                <section className="vlab-viewport-panel" aria-label="منظور النموذج ثلاثي الأبعاد">
                  <div className="vlab-table-meta">
                    <span><Move3D size={14} /> منظور ثلاثي الأبعاد</span>
                    <span>اسحب للتدوير · مرّر للتقريب</span>
                  </div>
                  <div className="vlab-viewport" data-testid="status-3d-viewport">
                    <div className="vlab-viewport-label"><span className="vlab-live-dot" /> النموذج جاهز للفحص</div>
                    <button type="button" className="vlab-viewport-close" onClick={() => setViewportOpen(false)} aria-label="إغلاق نافذة المنظور ثلاثي الأبعاد" title="إغلاق المنظور">
                      <X size={15} />
                    </button>
                    <ModelErrorBoundary key={modelUrl} fallback={null}>
                      <Suspense fallback={null}>
                        <LazyLabCanvas url={modelUrl} />
                      </Suspense>
                    </ModelErrorBoundary>
                    <div className="vlab-viewport-corner">K · LAB <span>01</span></div>
                  </div>
                </section>
              ) : (
                <button type="button" className="vlab-viewport-reopen" onClick={() => setViewportOpen(true)} aria-label="إعادة فتح المنظور ثلاثي الأبعاد">
                  <Move3D size={15} /><span>إظهار المنظور</span>
                </button>
              )}

              <section className={`vlab-drop-workspace ${draggingTool ? 'is-dragging' : ''}`} aria-label="مساحة الأدوات">
                <div className="vlab-workspace-heading">
                  <div><span className="vlab-workspace-index">02</span><strong>مساحة العمل</strong></div>
                  <span className="vlab-workspace-hint">{selectedTool ? 'المس المساحة لإضافة الأداة' : 'أفلت الأدوات هنا'}</span>
                </div>
                <div
                  className="vlab-drop-zone"
                  onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; }}
                  onDrop={handleDrop}
                  onClick={() => {
                    if (selectedTool) placeTool(selectedTool);
                    onSimulationSuccess('تم تجهيز الأداة في مساحة العمل');
                  }}
                  onKeyDown={handleWorkbenchKey}
                  role="region"
                  tabIndex={0}
                  aria-label={selectedTool ? `إضافة ${selectedTool} إلى مساحة العمل` : 'اختر أداة ثم اضغط هنا لإضافتها'}
                  data-testid="dropzone-tools"
                >
                  {placedTools.length > 0 && (
                    <div className="vlab-placed-tools" data-testid="status-tools-placed" aria-live="polite">
                      {placedTools.map((placed) => {
                        const Icon = getToolIcon(placed.kind);
                        return (
                          <div className="vlab-placed-tool" key={placed.id} data-testid={`placed-tool-${placed.id}`}>
                            <span className="vlab-placed-tool-icon"><Icon size={22} /></span>
                            <span className="vlab-placed-tool-copy"><strong>{placed.kind}</strong><small>جاهزة للاستخدام</small></span>
                            <button
                              type="button"
                              className="vlab-remove-tool"
                              aria-label={`إزالة ${placed.kind}`}
                              data-testid={`button-remove-tool-${placed.id}`}
                              onClick={(event) => {
                                event.stopPropagation();
                                setPlacedTools((current) => current.filter((item) => item.id !== placed.id));
                              }}
                            >×</button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
                <div className="vlab-table-footer">
                  <span data-testid="status-tool-count">{placedTools.length} أداة في مساحة العمل</span>
                  <button
                    type="button"
                    className="vlab-button vlab-button-run"
                    onClick={() => onSimulationSuccess('أحسنت! لقد ركبت الدائرة بنجاح')}
                    data-testid="button-run-simulation"
                  >
                    تشغيل التجربة <ArrowLeft size={17} />
                  </button>
                </div>
                <p className="vlab-touch-hint">للهواتف: اختر أداة من الصندوق ثم المس مساحة العمل.</p>
              </section>
            </div>
          </div>
        </section>
      )}
    </main>
  );
}
