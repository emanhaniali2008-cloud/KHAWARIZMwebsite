import { lazy, Suspense, useEffect, useState } from 'react';
import type { DragEvent, KeyboardEvent as ReactKeyboardEvent } from 'react';
import { ArrowLeft, Battery, Check, Crosshair, Move3D, RotateCcw, Scissors, Sparkles, Wrench, X } from 'lucide-react';
import './_group.css';
import './Sketch.css';

const Lab3DScene = lazy(() => import('./SketchScene'));

type ToolKind = 'scalpel' | 'wrench' | 'screwdriver' | 'battery';
type PlacedTool = { id: number; kind: ToolKind };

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

export function Sketch() {
  const selectedSubject = { id: 'sample-physics', title: 'العلوم والفيزياء' };
  const topic = 'تركيب دائرة كهربائية بسيطة';
  const [selectedTool, setSelectedTool] = useState<ToolKind | null>(null);
  const [placedTools, setPlacedTools] = useState<PlacedTool[]>([]);
  const [draggingTool, setDraggingTool] = useState<ToolKind | null>(null);
  const [nextToolId, setNextToolId] = useState(1);
  const [successMessage, setSuccessMessage] = useState('');
  const [showPlacementModal, setShowPlacementModal] = useState(false);
  const [viewportOpen, setViewportOpen] = useState(true);

  useEffect(() => {
    if (!showPlacementModal) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setShowPlacementModal(false);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [showPlacementModal]);

  const placeTool = (kind: ToolKind) => {
    setPlacedTools((current) => [...current, { id: nextToolId, kind }]);
    setNextToolId((current) => current + 1);
    setSelectedTool(null);
    setDraggingTool(null);
    setShowPlacementModal(true);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    const kind = event.dataTransfer.getData('text/virtual-lab-tool') as ToolKind || draggingTool;
    if (kind && tools.some((tool) => tool.kind === kind)) placeTool(kind);
  };

  const handleWorkbenchKey = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if ((event.key === 'Enter' || event.key === ' ') && selectedTool) {
      event.preventDefault();
      placeTool(selectedTool);
    }
  };

  const resetWorkbench = () => {
    setPlacedTools([]);
    setSelectedTool(null);
    setSuccessMessage('');
  };

  return (
    <main className="virtual-lab sketch-lab" dir="rtl">
      <header className="vlab-header">
        <div className="vlab-brand-mark" aria-hidden="true"><Sparkles size={20} /></div>
        <div className="vlab-header-copy">
          <span className="vlab-kicker">مختبر خوارزم</span>
          <h1>التعلّم بالتجربة</h1>
        </div>
        <span className="vlab-step-label">٣ / ٣</span>
      </header>

      <section className="vlab-workbench-screen" aria-labelledby="workbench-heading">
        <div className="vlab-workbench-heading">
          <div>
            <p className="vlab-overline">{selectedSubject.title}</p>
            <h2 id="workbench-heading">{topic}</h2>
            <p>جهّز أدواتك، ثم ابنِ التجربة على مساحة العمل.</p>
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
                onClick={() => { if (selectedTool) placeTool(selectedTool); }}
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
                  onClick={() => setSuccessMessage('أحسنت! لقد ركبت الدائرة بنجاح')}
                  data-testid="button-run-simulation"
                >
                  تشغيل التجربة <ArrowLeft size={17} />
                </button>
              </div>
              {successMessage && <p className="vlab-success-feedback" role="status">{successMessage}</p>}
              <p className="vlab-touch-hint">للهواتف: اختر أداة من الصندوق ثم المس مساحة العمل.</p>
            </section>
          </div>
        </div>
      </section>

      {showPlacementModal && (
        <div className="vlab-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowPlacementModal(false); }}>
          <section className="CustomModal" role="dialog" aria-modal="true" aria-labelledby="placement-modal-title" dir="rtl">
            <button type="button" className="vlab-modal-close" onClick={() => setShowPlacementModal(false)} aria-label="إغلاق رسالة التأكيد"><X size={18} /></button>
            <span className="vlab-modal-emblem" aria-hidden="true"><Check size={21} /></span>
            <p className="vlab-modal-eyebrow">تمت الإضافة</p>
            <h2 id="placement-modal-title">تم تجهيز الأداة في مساحة العمل</h2>
            <button type="button" className="vlab-button vlab-modal-action" onClick={() => setShowPlacementModal(false)}>متابعة التجربة <ArrowLeft size={16} /></button>
          </section>
        </div>
      )}
    </main>
  );
}
