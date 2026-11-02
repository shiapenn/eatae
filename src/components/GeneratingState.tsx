import { useEffect, useState } from "react";
import { useLanguage } from "@/i18n/LanguageContext";

interface GeneratingStateProps {
  onComplete: () => void;
}

export function GeneratingState({ onComplete }: GeneratingStateProps) {
  const { t } = useLanguage();
  const [currentStep, setCurrentStep] = useState(0);
  const [progress, setProgress] = useState(0);

  const STEPS = [
    t.generating.step1,
    t.generating.step2,
    t.generating.step3,
    t.generating.step4,
    t.generating.step5,
  ];

  useEffect(() => {
    const stepDuration = 1600; // ms per step
    const progressInterval = 50; // ms per progress update
    const progressIncrement = 100 / STEPS.length / (stepDuration / progressInterval);

    const progressTimer = setInterval(() => {
      setProgress((prev) => Math.min(prev + progressIncrement, 100));
    }, progressInterval);

    const stepTimer = setInterval(() => {
      setCurrentStep((prev) => {
        if (prev >= STEPS.length - 1) {
          clearInterval(stepTimer);
          clearInterval(progressTimer);
          setTimeout(onComplete, 500);
          return prev;
        }
        return prev + 1;
      });
    }, stepDuration);

    return () => {
      clearInterval(stepTimer);
      clearInterval(progressTimer);
    };
  }, [onComplete, STEPS.length]);

  return (
    <section className="min-h-screen min-h-screen-dvh flex items-center justify-center px-6">
      <div className="w-full max-w-md text-center">
        {/* Animated logo */}
        <div className="mb-12">
          <h2 className="text-5xl font-serif text-charcoal animate-pulse-soft">Eatae</h2>
          <div className="w-16 h-px bg-gold mx-auto mt-4" />
        </div>

        {/* Progress bar */}
        <div className="relative h-1 bg-stone-light rounded-full overflow-hidden mb-8">
          <div
            className="absolute inset-y-0 left-0 bg-gold transition-[width] duration-base ease-out motion-reduce:transition-none"
            style={{ width: `${progress}%` }}
          />
        </div>

        {/* Current step */}
        <div className="h-8">
          <p className="text-stone text-sm animate-fade-in" key={currentStep}>
            {STEPS[currentStep]}
          </p>
        </div>

        {/* Decorative elements */}
        <div className="mt-16 flex justify-center gap-2">
          {STEPS.map((_, i) => (
            <div
              key={i}
              className={`w-2 h-2 rounded-full transition-[background-color,transform] duration-base motion-reduce:transition-none ${
                i <= currentStep ? "bg-gold" : "bg-stone-light"
              }`}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
