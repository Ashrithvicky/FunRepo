export type UserRole = 'superadmin' | 'admin' | 'tenant';

export interface AdminPermissions {
  canEditRentDeposit: boolean;
  canDeleteRecords: boolean;
  canExportBackup: boolean;
}

export type AdminTab =
  | 'dashboard'
  | 'rooms'
  | 'tenants'
  | 'rent'
  | 'reminders'
  | 'expenses'
  | 'complaints'
  | 'notices'
  | 'backup';

export interface User {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  phone?: string;
  tenantId?: number;
  propertyIds?: number[];
  is_active?: boolean;
  permissions?: AdminPermissions;
}

export interface SharingRentItem {
  capacity: number;
  rent_per_bed: number;
  room_count: number;
}

export interface Property {
  id: number;
  name: string;
  address?: string;
  city?: string;
  phone?: string;
  email?: string;
  upi_id?: string;
  bank_account_name?: string;
  bank_account_number?: string;
  bank_ifsc?: string;
  status?: 'active' | 'archived';
  admin_id?: number | null;
  admin_name?: string;
  admin_email?: string;
  admin_active?: number;
  room_count?: number;
  active_tenants?: number;
  sharing_rents?: SharingRentItem[];
  created_at?: string;
}

export interface AdminAccount {
  id: number;
  name: string;
  email: string;
  phone?: string;
  is_active: boolean;
  permissions: AdminPermissions;
  assigned_property_id: number | null;
  assigned_property_name: string | null;
  assigned_property_status: 'active' | 'archived' | null;
  created_at: string;
}

export interface AdminSignupRequest {
  id: number;
  name: string;
  email: string;
  phone: string;
  requested_property_id?: string | null;
  status: 'pending' | 'approved' | 'rejected';
  reviewer_note?: string | null;
  assigned_property_id?: number | null;
  assigned_property_name?: string | null;
  created_at: string;
  reviewed_at?: string | null;
}

export interface Bed {
  id: number;
  room_id: number;
  bed_number: string;
  status: 'vacant' | 'occupied' | 'maintenance';
  tenant_id?: number;
  tenant_name?: string;
  tenant_phone?: string;
  tenant_status?: string;
}

export interface Room {
  id: number;
  property_id: number;
  room_number: string;
  floor: number;
  capacity: number;
  rent_per_bed: number;
  room_type: string;
  has_bathroom: number;
  occupied: number;
  vacant: number;
  beds: Bed[];
  created_at?: string;
}

export interface Tenant {
  id: number;
  user_id?: number;
  property_id: number;
  room_id: number;
  bed_id: number;
  name: string;
  phone: string;
  email?: string;
  id_type?: string;
  id_detail?: string;
  emergency_name?: string;
  emergency_phone?: string;
  rent: number;
  deposit: number;
  joined_date: string;
  checkout_date?: string | null;
  status: 'active' | 'checkedout';
  room_number?: string;
  bed_number?: string;
  current_month_paid?: number;
}

export interface Payment {
  id: number;
  property_id: number;
  tenant_id: number;
  tenant_name?: string;
  tenant_phone?: string;
  room_number?: string;
  bed_number?: string;
  property_name?: string;
  period: string;
  amount: number;
  date: string;
  method: 'UPI' | 'Cash' | 'Bank transfer' | 'Cheque' | 'Other';
  ref: string;
  receipt_no: string;
  status: string;
  created_at?: string;
}

export interface ReminderTenant extends Tenant {
  balance: number;
  isFullyPaid: boolean;
  whatsappUrl: string;
  reminderText: string;
  property_name?: string;
  paid_amount?: number;
}

export interface Expense {
  id: number;
  property_id: number;
  category: string;
  amount: number;
  date: string;
  note: string;
  created_at?: string;
}

export interface FinancialSummary {
  period: string;
  expectedRent: number;
  collectedRent: number;
  outstandingRent: number;
  totalExpenses: number;
  netCashFlow: number;
  totalDeposits: number;
  totalBeds: number;
  occupiedBeds: number;
  vacantBeds: number;
  occupancyRate: number;
  expenseBreakdown: { category: string; cat_total: number }[];
}

export interface Complaint {
  id: number;
  property_id: number;
  tenant_id: number;
  tenant_name?: string;
  tenant_phone?: string;
  room_number?: string;
  title: string;
  description: string;
  category: string;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  status: 'pending' | 'in_progress' | 'resolved';
  resolution_note?: string;
  created_at: string;
  updated_at?: string;
}

export interface Notice {
  id: number;
  property_id: number;
  title: string;
  message: string;
  priority: 'normal' | 'high' | 'urgent';
  created_at: string;
}

export type StayRequestType = 'Bed Change' | 'Room Change' | 'Visitor' | 'Move Out';
export type StayRequestStatus = 'pending' | 'in_progress' | 'approved' | 'rejected' | 'completed';

export interface StayRequest {
  id: number;
  property_id?: number;
  tenant_id?: number;
  tenant_name?: string;
  request_type: StayRequestType;
  title: string;
  description: string;
  target_date?: string;
  status: StayRequestStatus;
  admin_remark?: string;
  created_at: string;
  updated_at?: string;
}
