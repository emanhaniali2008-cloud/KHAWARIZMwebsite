import { lazy, Suspense, useEffect, useState } from 'react';
import type { DragEvent, FormEvent, KeyboardEvent } from 'react';
import { ArrowLeft, Battery, Check, Crosshair, Lightbulb, Move3D, RotateCcw, Scissors, Sparkles, Wrench, X } from 'lucide-react';
import { supabase } from '../lib/supabase.js';
import './VirtualLabScreen.css';

const Lab3DScene = lazy(() => import('./Lab3DScene'));

type Subject = { id: string; title: string };
type ToolKind = 'scalpel' | 'wrench' | 'screwdriver' | 'battery';
type PlacedTool = { id: number; kind: ToolKind };

type VirtualLabScreenProps = {
  onSimulationSuccess: (message: string) => void;
};

const tools: { kind: ToolKind; title: string; detail: string }[] = [
  { kind: 'scalpel', title: 'مشرط', detail: 'أداة دقيقة' },
  { kind: 'wrench', title: 'مفتاح ربط', detail: 'للفك والتركيب' },
  { kind: 'screwdriver', title: 'مفك براغي', detail: 'ضبط الوصلات' },
  { kind: 'battery', title: 'بطارية', detail: 'مصدر الطاقة' },
];

const toolIcon = (kind: ToolKind) => {
  if (kind === 'battery') return Battery;
  if (kind === 'wrench') return Wrench;
  if (kind === 'screwdriver') return Crosshair;
  return Scissors;
};

export default function VirtualLabScreen({ onSimulationSuccess }: VirtualLabScreenProps) {
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState('');
  const [phase, setPhase] = useState<'subjects' | 'topic' | 'workbench'>('subjects');
  const [selectedSubject, setSelectedSubject] = useState<Subject | null>(null);
  const [topic, setTopic] = useState('');
  const [selectedTool, setSelectedTool] = useState<ToolKind | null>(null);
  const [placedTools, setPlacedTools] = useState<PlacedTool[]>([]);
  const [draggingTool, setDraggingTool] = useState<ToolKind | null>(null);
  const [nextToolId, setNextToolId] = useState(1);
  const [viewportOpen, setViewportOpen] = useState(true);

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
      if (active) setSubjects((data ?? []).map((row) => ({ id: String(row.id), title: row.title || 'مادة بلا عنوان' })));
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

  const placeTool = (kind: ToolKind) => {
    setPlacedTools((current) => [...current, { id: nextToolId, kind }]);
    setNextToolId((current) => current + 1);
    setSelectedTool(null);
    setDraggingTool(null);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    const kind = event.dataTransfer.getData('text/virtual-lab-tool') as ToolKind || draggingTool;
    if (kind && tools.some((tool) => tool.kind === kind)) placeTool(kind);
  };

  const handleWorkbenchKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (selectedTool) placeTool(selectedTool);
    }
  };

  const beginTopic = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (selectedSubject && topic.trim()) setPhase('workbench');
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
          <button type="button" className="vlab-back" onClick={() => setPhase('subjects')}>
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
            <button type="submit" className="vlab-button vlab-button-primary" disabled={!topic.trim()}>
              بدء <ArrowLeft size={17} />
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
              <div className="vlab-bin-heading"><span>صندوق الأدوات</span><small>٤ أدوات</small></div>
              <p className="vlab-bin-hint">اسحب الأداة أو اخترها للمساحة</p>
              <div className="vlab-parts-list">
                {tools.map((tool) => {
                  const Icon = toolIcon(tool.kind);
                  const isPlaced = placedTools.some((placed) => placed.kind === tool.kind);
                  return (
                    <button
                      type="button"
                      key={tool.kind}
                      draggable
                      onDragStart={(event) => {
                        setDraggingTool(tool.kind);
                        event.dataTransfer.effectAllowed = 'copy';
                        event.dataTransfer.setData('text/virtual-lab-tool', tool.kind);
                      }}
                      onDragEnd={() => setDraggingTool(null)}
                      onClick={() => setSelectedTool((current) => current === tool.kind ? null : tool.kind)}
                      className={`vlab-part-card ${selectedTool === tool.kind ? 'is-selected' : ''} ${isPlaced ? 'is-placed' : ''}`}
                      aria-pressed={selectedTool === tool.kind}
                      data-testid={`tool-${tool.kind}`}
                    >
                      <span className={`vlab-part-icon vlab-part-${tool.kind}`}><Icon size={23} strokeWidth={1.8} /></span>
                      <span className="vlab-part-copy"><strong>{tool.title}</strong><small>{isPlaced ? 'موجودة في مساحة العمل' : tool.detail}</small></span>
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
                    <Suspense fallback={<div className="vlab-canvas-fallback" aria-busy="true" data-testid="status-3d-loading">جارٍ تجهيز المنظور ثلاثي الأبعاد</div>}>
                      <Lab3DScene />
                    </Suspense>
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
                  aria-label={selectedTool ? `إضافة ${tools.find((tool) => tool.kind === selectedTool)?.title} إلى مساحة العمل` : 'اختر أداة ثم اضغط هنا لإضافتها'}
                  data-testid="dropzone-tools"
                >
                  {placedTools.length === 0 ? (
                    <div className="vlab-table-prompt" data-testid="status-workspace-empty">
                      <span className="vlab-drop-mark"><ArrowLeft size={17} /></span>
                      <strong>{selectedTool ? 'اضغط لإضافة الأداة المختارة' : 'مساحة العمل بانتظارك'}</strong>
                      <span>اسحب الأدوات من الصندوق أو اخترها للمس</span>
                    </div>
                  ) : (
                    <div className="vlab-placed-tools" data-testid="status-tools-placed" aria-live="polite">
                      {placedTools.map((placed) => {
                        const tool = tools.find((item) => item.kind === placed.kind)!;
                        const Icon = toolIcon(placed.kind);
                        return (
                          <div className={`vlab-placed-tool vlab-placed-${placed.kind}`} key={placed.id} data-testid={`placed-tool-${placed.id}`}>
                            <span className="vlab-placed-tool-icon"><Icon size={22} /></span>
                            <span className="vlab-placed-tool-copy"><strong>{tool.title}</strong><small>جاهزة للاستخدام</small></span>
                            <button
                              type="button"
                              className="vlab-remove-tool"
                              aria-label={`إزالة ${tool.title}`}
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
