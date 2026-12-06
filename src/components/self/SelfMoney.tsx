import React, { useState } from 'react';
import type { SelfProps } from './selfTypes';
import { ExpenseBook } from '../khata/ExpenseBook';

/** Kharcha | Aamdani, both kept month by month with categories. */
export const SelfMoney: React.FC<SelfProps> = ({ transactions, addTransaction, deleteTransaction }) => {
  const [kind, setKind] = useState<'expense' | 'income'>('expense');
  return (
    <div className="space-y-4">
      <div className="ds-card inline-flex p-1">
        {([
          ['expense', 'Kharcha'],
          ['income', 'Aamdani'],
        ] as const).map(([k, label]) => (
          <button
            key={k}
            onClick={() => setKind(k)}
            className={`px-5 py-2 rounded-xl text-xs font-black ${kind === k ? 'bg-brand-900 text-white' : 'text-muted'}`}
          >
            {label}
          </button>
        ))}
      </div>
      <ExpenseBook key={kind} book="self" kind={kind} transactions={transactions} onAdd={addTransaction} onDelete={deleteTransaction} />
    </div>
  );
};
