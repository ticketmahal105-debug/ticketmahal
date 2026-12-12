import { useMemo } from 'react';
import { evaluatePasswordStrength } from '../../utils/passwordPolicy';

const LEVEL_STYLES = {
  Weak: { bar: 'bg-red-500', text: 'text-red-600' },
  Fair: { bar: 'bg-amber-500', text: 'text-amber-700' },
  Strong: { bar: 'bg-emerald-500', text: 'text-emerald-700' },
  'Very Strong': { bar: 'bg-emerald-700', text: 'text-emerald-800' },
};

export default function PasswordStrengthMeter({ password = '', email = '', fullName = '' }) {
  const analysis = useMemo(
    () => evaluatePasswordStrength(password, { email, fullName }),
    [password, email, fullName]
  );

  if (!password) {
    return (
      <div className="mt-1.5 text-[11px] text-ticket-charcoal/55 space-y-0.5">
        <p>Use at least 12 characters. Spaces and passphrases are allowed.</p>
      </div>
    );
  }

  const style = LEVEL_STYLES[analysis.label] || LEVEL_STYLES.Weak;

  return (
    <div className="mt-2 space-y-1.5" aria-live="polite">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-ticket-charcoal/55 font-medium">Password strength</span>
        <span className={`font-bold uppercase tracking-wide ${style.text}`}>{analysis.label}</span>
      </div>
      <div className="h-1.5 w-full bg-ticket-ivory rounded-full overflow-hidden border border-ticket-beige/60">
        <div
          className={`h-full transition-all duration-300 ${style.bar}`}
          style={{ width: `${analysis.percent}%` }}
        />
      </div>
      {analysis.guidance.length > 0 && (
        <ul className="text-[11px] text-ticket-charcoal/65 space-y-0.5 list-disc pl-4">
          {analysis.guidance.map((tip) => (
            <li key={tip}>{tip}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
