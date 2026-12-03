type CustomModalProps = {
  isOpen: boolean;
  message: string;
  onClose: () => void;
};

export default function CustomModal({ isOpen, message, onClose }: CustomModalProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/50 p-5" dir="rtl">
      <section
        role="alertdialog"
        aria-modal="true"
        aria-describedby="custom-modal-message"
        className="w-full max-w-md rounded-2xl bg-[#F5F0E6] p-6 text-center font-['Cairo'] text-[#173F35] shadow-2xl"
      >
        <p id="custom-modal-message" className="mb-6 whitespace-pre-line font-bold leading-relaxed">
          {message}
        </p>
        <button
          type="button"
          onClick={onClose}
          className="rounded-xl bg-[#173F35] px-6 py-2 font-semibold text-white transition hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D6A84F]"
        >
          حسناً
        </button>
      </section>
    </div>
  );
}
