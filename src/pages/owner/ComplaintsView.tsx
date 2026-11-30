import React, { useState, useEffect } from 'react';
import { Property, Complaint } from '../../types';
import { api } from '../../services/api';
import { useToast } from '../../components/Toast';
import { ComplaintCardSkeleton, InlineSpinner } from '../../components/LoadingStates';
import { Wrench, CheckCircle, Clock, AlertTriangle } from 'lucide-react';

interface ComplaintsViewProps {
  property: Property;
}

export const ComplaintsView: React.FC<ComplaintsViewProps> = ({ property }) => {
  const { showToast } = useToast();
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [loading, setLoading] = useState(true);
  const [updatingStatusId, setUpdatingStatusId] = useState<number | null>(null);
  const [filter, setFilter] = useState<'all' | 'pending' | 'in_progress' | 'resolved'>('all');

  const loadComplaints = async () => {
    try {
      const data = await api.getComplaints(property.id);
      setComplaints(data);
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadComplaints();
  }, [property.id]);

  const handleUpdateStatus = async (id: number, status: string) => {
    setUpdatingStatusId(id);
    try {
      await api.updateComplaintStatus(id, status);
      showToast(`Ticket status updated to ${status.replace('_', ' ')}`);
      loadComplaints();
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setUpdatingStatusId(null);
    }
  };

  const filtered = complaints.filter((c) => {
    if (filter === 'all') return true;
    return c.status === filter;
  });

  return (
    <div className="space-y-4">
      {/* Header */}
      <div>
        <h1 className="text-lg font-black text-slate-900 tracking-tight">Maintenance & Complaints</h1>
        <p className="text-[11px] text-slate-500 mt-0.5">
          Review, assign and resolve maintenance tickets raised by resident tenants.
        </p>
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center p-1 bg-slate-200/70 rounded-xl w-full overflow-x-auto no-scrollbar">
        {(['all', 'pending', 'in_progress', 'resolved'] as const).map((tab) => (
          <button
            key={tab}
            onClick={() => setFilter(tab)}
            className={`flex-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap transition capitalize ${
              filter === tab ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {tab.replace('_', ' ')}
          </button>
        ))}
      </div>

      {/* Complaints List */}
      {loading ? (
        <div className="grid grid-cols-1 gap-3.5" aria-busy="true" aria-label="Loading tickets...">
          {Array.from({ length: 4 }).map((_, i) => (
            <ComplaintCardSkeleton key={i} />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="py-10 text-center bg-white rounded-2xl border border-slate-200 text-slate-400 font-medium text-xs">
          No maintenance tickets in this category.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3.5">
          {filtered.map((item) => (
            <div
              key={item.id}
              className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-col justify-between"
            >
              <div>
                <div className="flex items-start justify-between gap-2.5">
                  <div>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 uppercase tracking-wider">
                      {item.category}
                    </span>
                    <h3 className="text-sm font-extrabold text-slate-900 mt-1.5">{item.title}</h3>
                    <p className="text-[11px] text-slate-500 mt-0.5 font-medium">
                      Raised by <strong className="text-slate-700">{item.tenant_name}</strong> · Room{' '}
                      {item.room_number || '—'} ({item.tenant_phone})
                    </p>
                  </div>

                  <span
                    className={`px-2 py-0.5 rounded-full text-[9px] font-extrabold uppercase tracking-wider shrink-0 ${
                      item.status === 'resolved'
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : item.status === 'in_progress'
                        ? 'bg-blue-50 text-blue-700 border border-blue-200'
                        : 'bg-amber-50 text-amber-700 border border-amber-200'
                    }`}
                  >
                    {item.status.replace('_', ' ')}
                  </span>
                </div>

                <p className="text-xs text-slate-600 bg-slate-50 rounded-xl p-3 border border-slate-100 my-3 leading-relaxed font-normal">
                  {item.description}
                </p>
              </div>

              {/* Status Update Buttons */}
              <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                <span className="text-[11px] text-slate-400 font-medium">{item.created_at.slice(0, 10)}</span>

                <div className="flex items-center gap-2">
                  {item.status !== 'in_progress' && item.status !== 'resolved' && (
                    <button
                      onClick={() => handleUpdateStatus(item.id, 'in_progress')}
                      disabled={updatingStatusId === item.id}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 font-bold text-xs transition disabled:opacity-50"
                    >
                      {updatingStatusId === item.id ? (
                        <>
                          <InlineSpinner size={12} className="text-blue-700" />
                          <span>Updating...</span>
                        </>
                      ) : (
                        <span>In Progress</span>
                      )}
                    </button>
                  )}
                  {item.status !== 'resolved' && (
                    <button
                      onClick={() => handleUpdateStatus(item.id, 'resolved')}
                      disabled={updatingStatusId === item.id}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 font-bold text-xs transition disabled:opacity-50"
                    >
                      {updatingStatusId === item.id ? (
                        <>
                          <InlineSpinner size={12} className="text-emerald-700" />
                          <span>Updating...</span>
                        </>
                      ) : (
                        <span>Resolve ✓</span>
                      )}
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
