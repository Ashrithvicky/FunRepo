export type UserRole = 'superadmin' | 'admin' | 'tenant';

export interface AdminPermissions {
  canEditRentDeposit: boolean;
  canDeleteRecords: boolean;
  canExportBackup: boolean;
}

export interface User {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  phone?: string | null;
  tenantId?: number;
  propertyIds?: number[];
  is_active?: boolean;
  permissions?: AdminPermissions;
}

export interface SessionTokens {
  token: string;
  refreshToken: string;
  expiresIn: number;
}

export interface SignInResponse extends SessionTokens {
  user: User;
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
  admin_name?: string | null;
  admin_email?: string | null;
  admin_active?: number | null;
  room_count?: number;
  active_tenants?: number;
  sharing_rents?: SharingRentItem[];
  created_at?: string;
}

export interface PropertyInput {
  name: string;
  address?: string;
  city?: string;
  phone?: string;
  email?: string;
  upi_id?: string;
  bank_account_name?: string;
  bank_account_number?: string;
  bank_ifsc?: string;
  adminId?: number | null;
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

export interface AccountDeletionRequest {
  id: number;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
  review_note: string;
  created_at: string;
  reviewed_at: string | null;
}

export interface AccountDeletionReview extends AccountDeletionRequest {
  user_id: number | null;
  user_name: string | null;
  user_email: string | null;
  user_role: UserRole | null;
}

export interface TenantInvitation {
  id: number;
  created_at: string;
  expires_at: string;
  revoked_at: string | null;
  consumed_at: string | null;
}

export interface NewTenantInvitation {
  id: number;
  expiresAt: string;
  code: string;
}

export interface TenantApplication {
  id: number;
  name: string;
  phone: string;
  email: string;
  id_type: string;
  id_detail: string;
  status: 'pending' | 'approved' | 'rejected';
  email_verified_at: string | null;
  identity_verified_at: string | null;
  review_note: string | null;
  reviewed_at: string | null;
  tenant_id: number | null;
  created_at: string;
}

export interface TenantApplicationInput {
  code: string;
  name: string;
  phone: string;
  email: string;
  password: string;
  idType: string;
  idDetail: string;
}

export interface ApplicationPlacement {
  roomId: number;
  bedId: number;
  rent: number;
  deposit: number;
  joinedDate: string;
}

export interface Bed {
  id: number;
  room_id: number;
  bed_number: string;
  status: 'vacant' | 'occupied' | 'maintenance';
  tenant_id?: number | null;
  tenant_name?: string | null;
  tenant_phone?: string | null;
  tenant_status?: string | null;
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
}

export interface RoomInput {
  roomNumber: string;
  floor: number;
  capacity: number;
  rentPerBed: number;
  roomType: string;
  hasBathroom: boolean;
}

export interface Tenant {
  id: number;
  user_id?: number | null;
  property_id: number;
  room_id: number;
  bed_id: number;
  name: string;
  phone: string;
  email?: string | null;
  id_type?: string;
  id_detail?: string;
  emergency_name?: string;
  emergency_phone?: string;
  share_contact?: number;
  rent: number;
  deposit: number;
  joined_date: string;
  checkout_date?: string | null;
  status: 'active' | 'checkedout';
  room_number?: string;
  bed_number?: string;
  current_month_paid?: number;
}

export interface TenantInput {
  name: string;
  phone: string;
  email?: string;
  rent: number;
  deposit?: number;
  idType?: string;
  idDetail?: string;
  emergencyName?: string;
  emergencyPhone?: string;
  shareContact?: boolean;
}

export interface NewTenantInput extends TenantInput {
  roomId: number;
  bedId: number;
  joinedDate: string;
  createPortalAccount?: boolean;
}

export type PaymentMethod = 'UPI' | 'Cash' | 'Bank transfer' | 'Cheque' | 'Other';
export type PaymentStatus = 'paid' | 'pending' | 'rejected';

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
  method: PaymentMethod;
  ref: string;
  receipt_no: string;
  status: PaymentStatus | null;
  review_note?: string | null;
  created_at?: string;
}

export interface Receipt extends Payment {
  monthly_rent: number;
  property_address?: string;
  property_city?: string;
}

export interface ReminderTenant {
  id: number;
  name: string;
  phone: string;
  rent: number;
  room_number: string;
  bed_number: string;
  property_name?: string;
  paid_amount: number;
  balance: number;
  isFullyPaid: boolean;
  whatsappUrl: string;
  reminderText: string;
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

export type ComplaintStatus = 'pending' | 'in_progress' | 'resolved';
export type ComplaintPriority = 'low' | 'medium' | 'high' | 'urgent';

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
  priority: ComplaintPriority;
  status: ComplaintStatus;
  resolution_note?: string | null;
  created_at: string;
  updated_at?: string | null;
}

export interface Notice {
  id: number;
  property_id: number;
  title: string;
  message: string;
  priority: string;
  created_at: string;
}

export type StayRequestType = 'Bed Change' | 'Room Change' | 'Visitor' | 'Move Out';
export type StayRequestStatus = 'pending' | 'in_progress' | 'approved' | 'rejected' | 'completed';

export interface StayRequest {
  id: number;
  request_type: StayRequestType;
  title: string;
  description: string;
  target_date?: string | null;
  status: StayRequestStatus;
  admin_remark?: string | null;
  created_at: string;
}

export interface StaffStayRequest extends StayRequest {
  tenant_name: string;
  room_number: string;
}

export interface TenantStay extends Tenant {
  floor: number;
  capacity: number;
  room_type: string;
  property_name: string;
  property_address?: string;
  property_city?: string;
  property_phone?: string;
  property_email?: string;
  property_upi_id?: string;
  property_bank_account_name?: string;
  property_bank_account_number?: string;
  property_bank_ifsc?: string;
  currentPeriod: string;
  currentMonthPaid: number;
  currentMonthDue: number;
}

export interface Roommate {
  id: number;
  name: string;
  bedNumber: string;
  phone: string;
}

export interface MeResponse {
  user: User;
  tenantDetails: TenantStay | null;
  properties: Property[];
}

export interface AuditLogEntry {
  id: number;
  user_id: number | null;
  user_name: string | null;
  user_email: string | null;
  user_role: string | null;
  action: string;
  details: string;
  ip: string | null;
  created_at: string;
}

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
  hasMore: boolean;
}

export interface MessageResponse {
  message: string;
}
