import { useCallback, useEffect, useState } from 'react';
import { Delete } from 'lucide-react';
import {
  CALC_OPERATORS,
  evaluateCalculatorExpression,
  formatCalculatorDisplay,
  isCurrentTimeUnlockCode,
} from '../utils/calculatorVault';

interface CalculatorVaultProps {
  isLocked: boolean;
  onUnlock: () => void;
}

export function CalculatorVault({ isLocked, onUnlock }: CalculatorVaultProps) {
  const [calcExp, setCalcExp] = useState('');
  const [justEvaluated, setJustEvaluated] = useState(false);
  const [hasError, setHasError] = useState(false);

  // Reset display whenever re-locked so nothing sensitive stays on screen
  useEffect(() => {
    if (isLocked) {
      setCalcExp('');
      setJustEvaluated(false);
      setHasError(false);
    }
  }, [isLocked]);

  // Lock background page scroll strictly while the calculator overlay is visible
  useEffect(() => {
    document.body.style.overflow = isLocked ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [isLocked]);

  const calcClear = useCallback(() => {
    setCalcExp('');
    setJustEvaluated(false);
    setHasError(false);
  }, []);

  const calcBack = useCallback(() => {
    if (justEvaluated || hasError) {
      calcClear();
      return;
    }
    setCalcExp((prev) => prev.slice(0, -1));
  }, [justEvaluated, hasError, calcClear]);

  const calcInput = useCallback(
    (val: string) => {
      const isOp = (CALC_OPERATORS as readonly string[]).includes(val);

      if (hasError) {
        setHasError(false);
        setJustEvaluated(false);
        if (isOp && val !== '-') {
          setCalcExp('');
          return;
        }
        setCalcExp(val === '.' ? '0.' : val);
        return;
      }

      if (justEvaluated) {
        setJustEvaluated(false);
        if (!isOp) {
          setCalcExp(val === '.' ? '0.' : val);
          return;
        }
      }

      setCalcExp((prev) => {
        const lastChar = prev.slice(-1);
        if (isOp) {
          if (prev === '' && val !== '-') return prev;
          if (prev === '-' && val !== '-') return prev;
          if ((CALC_OPERATORS as readonly string[]).includes(lastChar)) {
            return prev.slice(0, -1) + val;
          }
        }

        if (val === '.') {
          const parts = prev.split(/[+\-*/]/);
          const currentSegment = parts[parts.length - 1] || '';
          if (currentSegment.includes('.')) return prev;
          if (currentSegment === '') return `${prev}0.`;
        }

        if (prev.length >= 28) return prev;
        return prev + val;
      });
    },
    [hasError, justEvaluated]
  );

  const calcPercent = useCallback(() => {
    if (hasError) return;
    setJustEvaluated(false);
    setCalcExp((prev) => {
      if (!prev) return '';
      const match = /^(.*?)(\d+(?:\.\d+)?)$/.exec(prev);
      if (!match) return prev;
      const prefix = match[1];
      const num = Number(match[2]);
      if (!Number.isFinite(num)) return prev;
      return `${prefix}${Number((num / 100).toFixed(10))}`;
    });
  }, [hasError]);

  const calcEqual = useCallback(() => {
    // Step 1: Dynamic Current-Time Check (e.g. at 10:xx entering "10" unlocks; calculated results do not)
    if (!justEvaluated && !hasError && isCurrentTimeUnlockCode(calcExp)) {
      calcClear();
      onUnlock();
      return;
    }

    if (!calcExp || hasError) return;

    try {
      const next = evaluateCalculatorExpression(calcExp);
      if (!next) return;
      setCalcExp(next);
      setJustEvaluated(true);
      setHasError(false);
    } catch {
      setCalcExp('');
      setJustEvaluated(true);
      setHasError(true);
    }
  }, [calcExp, justEvaluated, hasError, calcClear, onUnlock]);

  // Keyboard shortcuts when calculator vault is open
  useEffect(() => {
    if (!isLocked) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        calcInput(e.key);
      } else if (e.key === '+' || e.key === '-' || e.key === '*' || e.key === '/') {
        e.preventDefault();
        calcInput(e.key);
      } else if (e.key === '.') {
        e.preventDefault();
        calcInput('.');
      } else if (e.key === '%') {
        e.preventDefault();
        calcPercent();
      } else if (e.key === 'Enter' || e.key === '=') {
        e.preventDefault();
        calcEqual();
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        calcBack();
      } else if (e.key === 'Escape' || e.key.toLowerCase() === 'c') {
        e.preventDefault();
        calcClear();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isLocked, calcInput, calcPercent, calcEqual, calcBack, calcClear]);

  const displayText = hasError ? 'Error' : formatCalculatorDisplay(calcExp);
  const lastChar = calcExp.slice(-1);

  const fontSizeClass =
    displayText.length > 14
      ? 'text-[clamp(28px,8vw,38px)]'
      : displayText.length > 9
      ? 'text-[clamp(38px,11vw,56px)]'
      : 'text-[clamp(48px,14vw,72px)]';

  return (
    <div
      id="calc-vault"
      role="application"
      aria-label="Calculator"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 999999,
        display: isLocked ? 'flex' : 'none',
      }}
      className="bg-black text-white flex-col justify-end select-none touch-manipulation safe-pt safe-pb"
    >
      <div className="w-full max-w-md mx-auto flex flex-col justify-end h-full px-3.5 sm:px-4 pb-4 sm:pb-6 pt-4 sm:pt-8">
        {/* Display */}
        <div className="flex-1 min-h-[72px] flex flex-col justify-end items-end px-2 pb-3 sm:pb-5 overflow-hidden">
          <div
            id="calc-display"
            className={`w-full text-right font-light tracking-tight font-sans tabular-nums break-all leading-none transition-all duration-100 ${fontSizeClass}`}
          >
            {displayText}
          </div>
        </div>

        {/* Keypad */}
        <div className="grid grid-cols-4 gap-2.5 sm:gap-3.5">
          {/* Row 1 */}
          <button
            type="button"
            onClick={calcClear}
            className="h-[clamp(56px,9.4dvh,80px)] rounded-full bg-[#A5A5A5] active:bg-[#D4D4D2] text-black text-2xl sm:text-[28px] font-medium flex items-center justify-center transition-transform active:scale-95"
          >
            {calcExp ? 'C' : 'AC'}
          </button>
          <button
            type="button"
            onClick={calcBack}
            aria-label="Backspace"
            className="h-[clamp(56px,9.4dvh,80px)] rounded-full bg-[#A5A5A5] active:bg-[#D4D4D2] text-black flex items-center justify-center transition-transform active:scale-95"
          >
            <Delete className="w-7 h-7 stroke-[2]" />
          </button>
          <button
            type="button"
            onClick={calcPercent}
            className="h-[clamp(56px,9.4dvh,80px)] rounded-full bg-[#A5A5A5] active:bg-[#D4D4D2] text-black text-2xl sm:text-[28px] font-medium flex items-center justify-center transition-transform active:scale-95"
          >
            %
          </button>
          <button
            type="button"
            onClick={() => calcInput('/')}
            aria-label="Divide"
            className={`h-[clamp(56px,9.4dvh,80px)] rounded-full text-3xl sm:text-[34px] font-normal flex items-center justify-center transition-all active:scale-95 ${
              lastChar === '/'
                ? 'bg-white text-[#FF9F0A]'
                : 'bg-[#FF9F0A] active:bg-[#FBC78D] text-white'
            }`}
          >
            ÷
          </button>

          {/* Row 2 */}
          {['7', '8', '9'].map((digit) => (
            <button
              key={digit}
              type="button"
              onClick={() => calcInput(digit)}
              className="h-[clamp(56px,9.4dvh,80px)] rounded-full bg-[#333333] active:bg-[#737373] text-white text-3xl sm:text-[32px] font-normal flex items-center justify-center transition-transform active:scale-95"
            >
              {digit}
            </button>
          ))}
          <button
            type="button"
            onClick={() => calcInput('*')}
            aria-label="Multiply"
            className={`h-[clamp(56px,9.4dvh,80px)] rounded-full text-3xl sm:text-[34px] font-normal flex items-center justify-center transition-all active:scale-95 ${
              lastChar === '*'
                ? 'bg-white text-[#FF9F0A]'
                : 'bg-[#FF9F0A] active:bg-[#FBC78D] text-white'
            }`}
          >
            ×
          </button>

          {/* Row 3 */}
          {['4', '5', '6'].map((digit) => (
            <button
              key={digit}
              type="button"
              onClick={() => calcInput(digit)}
              className="h-[clamp(56px,9.4dvh,80px)] rounded-full bg-[#333333] active:bg-[#737373] text-white text-3xl sm:text-[32px] font-normal flex items-center justify-center transition-transform active:scale-95"
            >
              {digit}
            </button>
          ))}
          <button
            type="button"
            onClick={() => calcInput('-')}
            aria-label="Subtract"
            className={`h-[clamp(56px,9.4dvh,80px)] rounded-full text-3xl sm:text-[34px] font-normal flex items-center justify-center transition-all active:scale-95 ${
              lastChar === '-'
                ? 'bg-white text-[#FF9F0A]'
                : 'bg-[#FF9F0A] active:bg-[#FBC78D] text-white'
            }`}
          >
            −
          </button>

          {/* Row 4 */}
          {['1', '2', '3'].map((digit) => (
            <button
              key={digit}
              type="button"
              onClick={() => calcInput(digit)}
              className="h-[clamp(56px,9.4dvh,80px)] rounded-full bg-[#333333] active:bg-[#737373] text-white text-3xl sm:text-[32px] font-normal flex items-center justify-center transition-transform active:scale-95"
            >
              {digit}
            </button>
          ))}
          <button
            type="button"
            onClick={() => calcInput('+')}
            aria-label="Add"
            className={`h-[clamp(56px,9.4dvh,80px)] rounded-full text-3xl sm:text-[34px] font-normal flex items-center justify-center transition-all active:scale-95 ${
              lastChar === '+'
                ? 'bg-white text-[#FF9F0A]'
                : 'bg-[#FF9F0A] active:bg-[#FBC78D] text-white'
            }`}
          >
            +
          </button>

          {/* Row 5 */}
          <button
            type="button"
            onClick={() => calcInput('0')}
            className="col-span-2 h-[clamp(56px,9.4dvh,80px)] rounded-full bg-[#333333] active:bg-[#737373] text-white text-3xl sm:text-[32px] font-normal flex items-center justify-start pl-7 sm:pl-8 transition-transform active:scale-95"
          >
            0
          </button>
          <button
            type="button"
            onClick={() => calcInput('.')}
            className="h-[clamp(56px,9.4dvh,80px)] rounded-full bg-[#333333] active:bg-[#737373] text-white text-3xl sm:text-[32px] font-normal flex items-center justify-center transition-transform active:scale-95"
          >
            .
          </button>
          <button
            type="button"
            onClick={calcEqual}
            aria-label="Equals"
            className="h-[clamp(56px,9.4dvh,80px)] rounded-full bg-[#FF9F0A] active:bg-[#FBC78D] text-white text-3xl sm:text-[34px] font-normal flex items-center justify-center transition-transform active:scale-95"
          >
            =
          </button>
        </div>
      </div>
    </div>
  );
}
