import React, { useState } from 'react';
import { FileSpreadsheet } from 'lucide-react';
import type { Bill, Customer, ShopProfile, Transaction } from '../../types';
import { downloadBlob } from '../../lib/pdf';

interface Props {
  profile: ShopProfile;
  customers: Customer[];
  transactions: Transaction[];
  bills: Bill[];
  className?: string;
}

/** Download the khata as an Excel report (Summary, Mahine-war, Grahak, Entries, Bills, Kharcha). */
export const ExcelExportButton: React.FC<Props> = ({ profile, customers, transactions, bills, className }) => {
  const [busy, setBusy] = useState(false);
  const run = async () => {
    const hasSelf = transactions.some((t) => t.book === 'self');
    const includeSelf = hasSelf ? confirm('Apna (Self) kharcha bhi Excel mein shaamil karein?\n\nOK = haan, Cancel = sirf dukaan ka data') : false;
    setBusy(true);
    try {
      const { buildKhataWorkbook } = await import('../../lib/excel');
      const blob = await buildKhataWorkbook({ profile, customers, transactions, bills, includeSelf });
      const date = new Date().toISOString().slice(0, 10);
      downloadBlob(blob, `${profile.name.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'khata'}-${date}.xlsx`);
    } catch {
      alert('Excel file nahi ban payi. Dobara koshish karein.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <button
      onClick={run}
      aria-label="Excel report"
      title="Excel report"
      disabled={busy}
      className={
        className ??
        'ds-btn ds-btn-secondary'
      }
    >
      <FileSpreadsheet className="w-4 h-4 text-brand" />
      <span className={className ? '' : 'hidden sm:inline'}>{busy ? 'Ban rahi hai...' : 'Excel report'}</span>
    </button>
  );
};
