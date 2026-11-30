import React, { useState } from 'react';
import { Property } from '../../types';
import { api } from '../../services/api';
import { useToast } from '../../components/Toast';
import { ButtonSpinner } from '../../components/LoadingStates';
import { Download, ShieldCheck, Database, HardDriveDownload } from 'lucide-react';

interface BackupViewProps {
  property: Property;
}

export const BackupView: React.FC<BackupViewProps> = ({ property }) => {
  const { showToast } = useToast();
  const [exporting, setExporting] = useState(false);

  const handleExport = () => {
    setExporting(true);
    try {
      const url = api.getBackupExportUrl(property.id);
      // Use an anchor element for download — works in browser AND Capacitor WebView.
      // window.open() is blocked in some Capacitor configurations.
      const a = document.createElement('a');
      a.href = url;
      a.download = `staydesk-backup-${property.id}-${Date.now()}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      showToast('Export downloaded successfully!');
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setTimeout(() => setExporting(false), 1200);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-black text-slate-900 tracking-tight">Data Backup & Export</h1>
        <p className="text-[11px] text-slate-500 mt-0.5">
          Export your complete property records into standard JSON format for archiving.
        </p>
      </div>

      <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-brand-50 border border-brand-200 flex items-center justify-center text-brand-600 shrink-0">
            <Database className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-extrabold text-slate-900">Export Property Dataset</h2>
            <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
              Downloads a timestamped snapshot of all rooms, beds, resident profiles, rent transactions, receipts, and expense ledgers for <strong>{property.name}</strong>.
            </p>
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 space-y-1.5">
          <div className="flex items-center gap-2 font-bold text-slate-800">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>Production Data Security</span>
          </div>
          <p className="text-[11px] leading-relaxed">
            The generated backup contains operational tenant data. Store the file securely and restrict access to authorized personnel only. Full ID references are minimized according to data privacy guidelines.
          </p>
        </div>

        <div className="pt-1">
          <button
            onClick={handleExport}
            disabled={exporting}
            className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-bold text-xs shadow-md transition active:scale-95 disabled:opacity-60"
          >
            {exporting ? (
              <ButtonSpinner label="Generating Backup Archive..." />
            ) : (
              <>
                <HardDriveDownload className="w-4 h-4" />
                <span>Download JSON Backup Archive</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
