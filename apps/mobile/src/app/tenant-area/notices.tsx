import React from 'react';
import { NoticeList } from '../../components/NoticeList';
import { useNotices, useTenantStay } from '../../hooks/queries';

export default function TenantNotices() {
  const stay = useTenantStay();
  const notices = useNotices(stay.data?.property_id);
  return <NoticeList query={notices} />;
}
