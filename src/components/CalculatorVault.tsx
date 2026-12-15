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
  const [prevExpression, setPrevExpression] = useState('');
  const [justEvaluated, setJustEvaluated] = useState(false);
  const [hasError, setHasError] = useState(false);

  // Reset display whenever re-locked so nothing sensitive stays on screen
  useEffect(() => {
    if (isLocked) {
      setCalcExp('');
      setPrevExpression('');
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
    setPrevExpression('');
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
        setPrevExpression('');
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
          setPrevExpression('');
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
      setPrevExpression(formatCalculatorDisplay(calcExp));
      setCalcExp(next);
      setJustEvaluated(true);
      setHasError(false);
    } catch {
      setPrevExpression(formatCalculatorDisplay(calcExp));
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
      ? 'text-[clamp(28px,7.8vw,40px)]'
      : displayText.length > 9
      ? 'text-[clamp(38px,10.5vw,58px)]'
      : 'text-[clamp(50px,14vw,76px)]';

  const keyHeightClass = 'h-[clamp(56px,9.2dvh,80px)]';
  const numBtnClass = `${keyHeightClass} rounded-full bg-[#242428] hover:bg-[#303036] active:bg-[#4A4A52] text-white text-[clamp(24px,6.4vw,32px)] font-normal flex items-center justify-center ring-1 ring-white/[0.06] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] transition-all duration-75 active:scale-94`;
  const fnBtnClass = `${keyHeightClass} rounded-full bg-[#9E9EA6] hover:bg-[#B4B4BC] active:bg-[#D4D4DA] text-[#0B0B0D] text-[clamp(20px,5.4vw,26px)] font-semibold flex items-center justify-center shadow-[inset_0_1px_0_rgba(255,255,255,0.4)] transition-all duration-75 active:scale-94`;
  const opBtnClass = (op: string) =>
    `${keyHeightClass} rounded-full text-[clamp(26px,7vw,34px)] font-medium flex items-center justify-center transition-all duration-100 active:scale-94 ${
      lastChar === op
        ? 'bg-white text-[#FF9F0A] ring-2 ring-[#FF9F0A]/70 shadow-[0_0_18px_rgba(255,159,10,0.3)]'
        : 'bg-gradient-to-b from-[#FFA926] to-[#F08C00] hover:brightness-110 active:brightness-125 text-white shadow-[0_6px_16px_rgba(255,159,10,0.22),inset_0_1px_0_rgba(255,255,255,0.28)]'
    }`;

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
      className="bg-[#050507] text-white flex-col justify-end select-none touch-manipulation safe-pt safe-pb"
    >
      <div className="w-full max-w-md mx-auto flex flex-col justify-end h-full px-4 pb-5 pt-4">
        {/* Subtle Glass Display Panel */}
        <div className="flex-1 min-h-[84px] flex flex-col justify-end items-end px-2 pb-4 sm:pb-6 overflow-hidden">
          <div className="min-h-6 text-right text-sm sm:text-base font-normal text-[#7E7E88] tabular-nums tracking-tight mb-1.5 truncate max-w-full">
            {prevExpression ? `${prevExpression} =` : ''}
          </div>
          <div
            id="calc-display"
            className={`w-full text-right font-light tracking-tight font-sans tabular-nums break-all leading-none transition-all duration-100 ${fontSizeClass}`}
          >
            {displayText}
          </div>
        </div>

        {/* Keypad */}
        <div className="rounded-[28px] bg-white/[0.025] border border-white/[0.06] p-3 sm:p-3.5 backdrop-blur-md shadow-[0_-8px_32px_rgba(0,0,0,0.6)]">
          <div className="grid grid-cols-4 gap-2.5 sm:gap-3">
            {/* Row 1 */}
            <button type="button" onClick={calcClear} className={fnBtnClass}>
              {calcExp ? 'C' : 'AC'}
            </button>
            <button type="button" onClick={calcBack} aria-label="Backspace" className={fnBtnClass}>
              <Delete className="w-6 h-6 sm:w-7 sm:h-7 stroke-[2]" />
            </button>
            <button type="button" onClick={calcPercent} className={fnBtnClass}>
              %
            </button>
            <button type="button" onClick={() => calcInput('/')} aria-label="Divide" className={opBtnClass('/')}>
              ÷
            </button>

            {/* Row 2 */}
            {['7', '8', '9'].map((digit) => (
              <button key={digit} type="button" onClick={() => calcInput(digit)} className={numBtnClass}>
                {digit}
              </button>
            ))}
            <button type="button" onClick={() => calcInput('*')} aria-label="Multiply" className={opBtnClass('*')}>
              ×
            </button>

            {/* Row 3 */}
            {['4', '5', '6'].map((digit) => (
              <button key={digit} type="button" onClick={() => calcInput(digit)} className={numBtnClass}>
                {digit}
              </button>
            ))}
            <button type="button" onClick={() => calcInput('-')} aria-label="Subtract" className={opBtnClass('-')}>
              −
            </button>

            {/* Row 4 */}
            {['1', '2', '3'].map((digit) => (
              <button key={digit} type="button" onClick={() => calcInput(digit)} className={numBtnClass}>
                {digit}
              </button>
            ))}
            <button type="button" onClick={() => calcInput('+')} aria-label="Add" className={opBtnClass('+')}>
              +
            </button>

            {/* Row 5 */}
            <button
              type="button"
              onClick={() => calcInput('0')}
              className={`col-span-2 ${keyHeightClass} rounded-full bg-[#242428] hover:bg-[#303036] active:bg-[#4A4A52] text-white text-[clamp(24px,6.4vw,32px)] font-normal flex items-center justify-start pl-7 sm:pl-8 ring-1 ring-white/[0.06] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] transition-all duration-75 active:scale-94`}
            >
              0
            </button>
            <button type="button" onClick={() => calcInput('.')} className={numBtnClass}>
              .
            </button>
            <button
              type="button"
              onClick={calcEqual}
              aria-label="Equals"
              className={`${keyHeightClass} rounded-full bg-gradient-to-b from-[#FFA926] to-[#F08C00] hover:brightness-110 active:brightness-125 text-white text-[clamp(26px,7vw,34px)] font-medium flex items-center justify-center shadow-[0_6px_16px_rgba(255,159,10,0.28),inset_0_1px_0_rgba(255,255,255,0.28)] transition-all duration-75 active:scale-94`}
            >
              =
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
