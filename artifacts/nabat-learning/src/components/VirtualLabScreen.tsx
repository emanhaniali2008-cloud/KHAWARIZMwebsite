import { useEffect, useState } from 'react';
import type { DragEvent, FormEvent, KeyboardEvent } from 'react';
import { ArrowLeft, Battery, Cable, Check, Lightbulb, RotateCcw, Sparkles } from 'lucide-react';
import { supabase } from '../lib/supabase.js';
import './VirtualLabScreen.css';

type Subject = { id: string; title: string };
type PartKind = 'battery' | 'lamp' | 'wire';
type PlacedPart = { kind: PartKind; x: number; y: number };

type VirtualLabScreenProps = {
  onSimulationSuccess: (message: string) => void;
};

const parts: { kind: PartKind; title: string; detail: string }[] = [
  { kind: 'battery', title: 'بطارية', detail: 'مصدر الطاقة' },
  { kind: 'lamp', title: 'مصباح', detail: 'مستهلك الطاقة' },
  { kind: 'wire', title: 'سلك توصيل', detail: 'مسار التيار' },
];

const partIcon = (kind: PartKind) => {
  if (kind === 'battery') return Battery;
  if (kind === 'lamp') return Lightbulb;
  return Cable;
};

export default function VirtualLabScreen({ onSimulationSuccess }: VirtualLabScreenProps) {
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState('');
  const [phase, setPhase] = useState<'subjects' | 'topic' | 'workbench'>('subjects');
  const [selectedSubject, setSelectedSubject] = useState<Subject | null>(null);
  const [topic, setTopic] = useState('');
  const [selectedPart, setSelectedPart] = useState<PartKind | null>(null);
  const [placedParts, setPlacedParts] = useState<PlacedPart[]>([]);
  const [draggingPart, setDraggingPart] = useState<PartKind | null>(null);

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

  const placePart = (kind: PartKind, x: number, y: number) => {
    setPlacedParts((current) => [
      ...current.filter((part) => part.kind !== kind),
      { kind, x: Math.min(91, Math.max(9, x)), y: Math.min(82, Math.max(14, y)) },
    ]);
    setSelectedPart(null);
    setDraggingPart(null);
  };

  const placeAt = (target: HTMLElement, clientX: number, clientY: number, kind: PartKind) => {
    const bounds = target.getBoundingClientRect();
    placePart(kind, ((clientX - bounds.left) / bounds.width) * 100, ((clientY - bounds.top) / bounds.height) * 100);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    const kind = event.dataTransfer.getData('text/virtual-lab-part') as PartKind || draggingPart;
    if (kind && parts.some((part) => part.kind === kind)) placeAt(event.currentTarget, event.clientX, event.clientY, kind);
  };

  const handleWorkbenchKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (selectedPart) placePart(selectedPart, 50, 49);
    }
  };

  const beginTopic = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (selectedSubject && topic.trim()) setPhase('workbench');
  };

  const resetWorkbench = () => {
    setPlacedParts([]);
    setSelectedPart(null);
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
              <p>اسحب القطع إلى الطاولة، أو اختر قطعة ثم المس موضعها.</p>
            </div>
            <button type="button" className="vlab-reset" onClick={resetWorkbench} aria-label="إعادة القطع إلى البداية" title="إعادة الترتيب">
              <RotateCcw size={17} />
            </button>
          </div>

          <div className="vlab-lab-layout">
            <aside className="vlab-parts-bin" aria-label="صندوق القطع">
              <div className="vlab-bin-heading"><span>صندوق القطع</span><small>٣ قطع</small></div>
              <p className="vlab-bin-hint">اسحب قطعة أو اضغط لاختيارها</p>
              <div className="vlab-parts-list">
                {parts.map((part) => {
                  const Icon = partIcon(part.kind);
                  const isPlaced = placedParts.some((placed) => placed.kind === part.kind);
                  return (
                    <button
                      type="button"
                      key={part.kind}
                      draggable
                      onDragStart={(event) => {
                        setDraggingPart(part.kind);
                        event.dataTransfer.effectAllowed = 'copy';
                        event.dataTransfer.setData('text/virtual-lab-part', part.kind);
                      }}
                      onDragEnd={() => setDraggingPart(null)}
                      onClick={() => setSelectedPart((current) => current === part.kind ? null : part.kind)}
                      className={`vlab-part-card ${selectedPart === part.kind ? 'is-selected' : ''} ${isPlaced ? 'is-placed' : ''}`}
                      aria-pressed={selectedPart === part.kind}
                    >
                      <span className={`vlab-part-icon vlab-part-${part.kind}`}><Icon size={23} strokeWidth={1.8} /></span>
                      <span className="vlab-part-copy"><strong>{part.title}</strong><small>{isPlaced ? 'على الطاولة' : part.detail}</small></span>
                      {isPlaced && <Check className="vlab-part-check" size={16} aria-label="تم وضعها" />}
                    </button>
                  );
                })}
              </div>
              <div className="vlab-bin-note"><span className="vlab-note-dot" />يمكنك تحريك القطع في أي وقت</div>
            </aside>

            <div className="vlab-table-area">
              <div className="vlab-table-meta"><span>منضدة التجربة</span><span>اسحب وأفلت هنا</span></div>
              <div
                className={`vlab-table ${draggingPart ? 'is-dragging' : ''}`}
                onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; }}
                onDrop={handleDrop}
                onClick={(event) => {
                  if (selectedPart) placeAt(event.currentTarget, event.clientX, event.clientY, selectedPart);
                }}
                onKeyDown={handleWorkbenchKey}
                role="button"
                tabIndex={0}
                aria-label={selectedPart ? `ضع ${parts.find((part) => part.kind === selectedPart)?.title} على الطاولة` : 'طاولة التجربة. اختر قطعة ثم اضغط هنا لوضعها'}
              >
                <div className="vlab-table-top" aria-hidden="true" />
                <div className="vlab-table-edge" aria-hidden="true" />
                {placedParts.map((placed) => {
                  const Icon = partIcon(placed.kind);
                  const title = parts.find((part) => part.kind === placed.kind)?.title ?? '';
                  return (
                    <div
                      key={placed.kind}
                      className={`vlab-placed-part vlab-placed-${placed.kind}`}
                      style={{ left: `${placed.x}%`, top: `${placed.y}%` }}
                      aria-label={title}
                    >
                      <Icon size={placed.kind === 'wire' ? 39 : 28} strokeWidth={1.8} />
                      <span>{title}</span>
                    </div>
                  );
                })}
                {placedParts.length === 0 && (
                  <div className="vlab-table-prompt">
                    <span className="vlab-drop-mark"><ArrowLeft size={17} /></span>
                    <strong>{selectedPart ? 'المس الطاولة لوضع القطعة' : 'طاولتك جاهزة'}</strong>
                    <span>أفلت القطع هنا لتبدأ التركيب</span>
                  </div>
                )}
                <div className="vlab-table-legs" aria-hidden="true"><i /><i /><i /><i /></div>
              </div>
              <div className="vlab-table-footer">
                <span>{placedParts.length} من ٣ قطع على الطاولة</span>
                <button
                  type="button"
                  className="vlab-button vlab-button-run"
                  onClick={() => onSimulationSuccess('أحسنت! لقد ركبت الدائرة بنجاح')}
                >
                  تشغيل <ArrowLeft size={17} />
                </button>
              </div>
              <p className="vlab-touch-hint">للهواتف: اختر قطعة من الصندوق ثم المس مكانها على الطاولة.</p>
            </div>
          </div>
        </section>
      )}
    </main>
  );
}
