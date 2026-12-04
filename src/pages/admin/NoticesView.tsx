import React, { useState, useEffect } from 'react';
import { Property, Notice } from '../../types';
import { api } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/Toast';
import { InlineSpinner, NoticeCardSkeleton } from '../../components/LoadingStates';
import { Plus, Megaphone, Calendar, Trash2 } from 'lucide-react';

interface NoticesViewProps {
  property: Property;
  onOpenAddNotice: () => void;
}

export const NoticesView: React.FC<NoticesViewProps> = ({ property, onOpenAddNotice }) => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [notices, setNotices] = useState<Notice[]>([]);
  const [loading, setLoading] = useState(true);
  const [deletingNoticeId, setDeletingNoticeId] = useState<number | null>(null);

  const canDeleteRecords = user?.role === 'superadmin' || user?.permissions?.canDeleteRecords !== false;

  const loadNotices = async () => {
    try {
      const data = await api.getNotices(property.id);
      setNotices(data);
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setLoading(true);
    loadNotices();
  }, [property.id]);

  const handleDeleteNotice = async (id: number, title: string) => {
    if (!confirm(`Delete announcement "${title}"?`)) return;
    setDeletingNoticeId(id);
    try {
      await api.deleteNotice(id);
      showToast('Announcement deleted');
      loadNotices();
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setDeletingNoticeId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-lg font-black text-slate-900 tracking-tight">Notice Board</h1>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Announcements, rules & maintenance alerts
          </p>
        </div>
        <button
          onClick={onOpenAddNotice}
          className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-sm transition active:scale-95 shrink-0 whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Post Announcement</span>
        </button>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 gap-3.5" aria-busy="true" aria-label="Loading announcements...">
          {Array.from({ length: 4 }).map((_, i) => (
            <NoticeCardSkeleton key={i} />
          ))}
        </div>
      ) : notices.length === 0 ? (
        <div className="py-10 text-center bg-white rounded-2xl border border-slate-200 text-slate-400 font-medium text-xs">
          No notices posted yet. Tap Post Announcement to publish one.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3.5">
          {notices.map((n) => (
            <div
              key={n.id}
              className={`p-4 rounded-2xl border shadow-sm space-y-2.5 ${
                n.priority === 'urgent'
                  ? 'bg-rose-50/70 border-rose-200'
                  : n.priority === 'high'
                  ? 'bg-amber-50/70 border-amber-200'
                  : 'bg-white border-slate-200'
              }`}
            >
              <div className="flex items-start justify-between gap-2.5">
                <div className="flex items-center gap-2 min-w-0">
                  <Megaphone
                    className={`w-4 h-4 shrink-0 ${
                      n.priority === 'urgent'
                        ? 'text-rose-600'
                        : n.priority === 'high'
                        ? 'text-amber-600'
                        : 'text-blue-600'
                    }`}
                  />
                  <h3 className="font-extrabold text-slate-900 text-sm">{n.title}</h3>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wider shrink-0 ${
                    n.priority === 'urgent'
                      ? 'bg-rose-100 text-rose-800'
                      : n.priority === 'high'
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {n.priority}
                </span>
              </div>

              <p className="text-xs text-slate-700 leading-relaxed font-medium">{n.message}</p>

              <div className="text-[11px] text-slate-400 pt-2 border-t border-slate-200/60 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5" />
                  <span>Posted on {n.created_at.slice(0, 10)}</span>
                </div>
                {canDeleteRecords && (
                  <button
                    type="button"
                    onClick={() => handleDeleteNotice(n.id, n.title)}
                    disabled={deletingNoticeId === n.id}
                    aria-label={`Delete notice ${n.title}`}
                    className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 transition disabled:opacity-50"
                  >
                    {deletingNoticeId === n.id ? (
                      <InlineSpinner size={14} className="text-rose-600" />
                    ) : (
                      <Trash2 className="w-3.5 h-3.5" />
                    )}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
