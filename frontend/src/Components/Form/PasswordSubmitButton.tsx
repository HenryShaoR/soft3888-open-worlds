import { useEffect, useRef, type ReactNode } from "react";
import confetti from "canvas-confetti";
import { validatePassword } from "../../utils/password";
import { authButtonClassName } from "../Layout";
import Spinner from "../UI/Spinner";

type PasswordSubmitButtonProps = {
  password: string;
  passwordInputId: string;
  disabled?: boolean;
  submitting?: boolean;
  children: ReactNode;
};

const CONFETTI_COLORS = ["#86efac", "#facc15", "#c4b5fd", "#f9fafb"];

export default function PasswordSubmitButton({
  password,
  passwordInputId,
  disabled = false,
  submitting = false,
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
      colors: CONFETTI_COLORS,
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
      disabled={disabled || submitting || !isPasswordValid}
      aria-describedby={`${passwordInputId}-requirements`}
      className={authButtonClassName}
    >
      {submitting ? <Spinner /> : children}
    </button>
  );
}
