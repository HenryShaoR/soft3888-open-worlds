import { useEffect, useRef, type ReactNode } from "react";
import confetti from "canvas-confetti";
import { validatePassword } from "../../utils/password";

type PasswordSubmitButtonProps = {
  password: string;
  passwordInputId: string;
  disabled?: boolean;
  children: ReactNode;
};

export default function PasswordSubmitButton({
  password,
  passwordInputId,
  disabled = false,
  children,
}: PasswordSubmitButtonProps) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const isPasswordValid = validatePassword(password) === "";

  // A valid-to-valid edit does not replay the celebration.
  useEffect(() => {
    if (!isPasswordValid || !buttonRef.current) return;

    const button = buttonRef.current.getBoundingClientRect();
    void confetti({
      particleCount: 75,
      spread: 360,
      startVelocity: 24,
      gravity: 0.6,
      ticks: 70,
      scalar: 0.8,
      shapes: ["star", "circle"],
      colors: ["#86efac", "#facc15", "#c4b5fd", "#f9fafb"],
      origin: {
        x: (button.left + button.width / 2) / window.innerWidth,
        y: (button.top + button.height / 2) / window.innerHeight,
      },
      disableForReducedMotion: true,
    });

    return () => {
      confetti.reset();
    };
  }, [isPasswordValid]);

  return (
    <button
      ref={buttonRef}
      type="submit"
      disabled={disabled || !isPasswordValid}
      aria-describedby={`${passwordInputId}-requirements`}
      className="mt-2 w-full rounded-xl border border-white/[0.08] bg-gray-300 px-4 py-3.5 text-sm font-semibold text-gray-900 shadow-[0_8px_30px_rgba(0,0,0,0.20)] transition duration-300 ease-in-out enabled:cursor-pointer enabled:hover:bg-gray-200 enabled:hover:shadow-[0_10px_35px_rgba(0,0,0,0.28)] focus:outline-none focus:ring-4 focus:ring-gray-300/20 enabled:active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-gray-700 disabled:text-gray-400 disabled:shadow-none motion-reduce:transition-none"
    >
      {children}
    </button>
  );
}
