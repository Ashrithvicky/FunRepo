import type { Response, Router } from 'express';
import ExcelJS from 'exceljs';
import { db, logAudit } from '../db.ts';
import {
  authenticateToken,
  requireAdminPermission,
  requireRole,
  verifyPropertyAccess,
  type AuthRequest,
} from '../auth.ts';
import { getAdminPropertyIds, getBackupExportData } from '../queries.ts';
import { now, today } from '../clock.ts';
import { asyncHandler } from '../http/middleware.ts';

function addStyledExcelSheet(
  workbook: ExcelJS.Workbook,
  title: string,
  columns: Array<{ header: string; key: string; width?: number }>,
  rows: Record<string, unknown>[]
) {
  const sheet = workbook.addWorksheet(title);
  sheet.columns = columns.map((col) => ({
    header: col.header,
    key: col.key,
    width: col.width ?? Math.max(col.header.length + 4, 16),
  }));

  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF1D3CC8' },
  };
  headerRow.alignment = { vertical: 'middle', horizontal: 'left' };
  headerRow.height = 22;
  sheet.views = [{ state: 'frozen', ySplit: 1 }];

  for (const row of rows) {
    sheet.addRow(row);
  }

  // Widen columns to fit cell values cleanly up to a sensible cap
  sheet.columns.forEach((col) => {
    let maxLen = typeof col.header === 'string' ? col.header.length + 3 : 14;
    col.eachCell?.({ includeEmpty: false }, (cell) => {
      const len = String(cell.value ?? '').length + 2;
      if (len > maxLen) maxLen = len;
    });
    col.width = Math.min(Math.max(maxLen, 12), 42);
  });
}

export function registerBackupRoutes(api: Router): void {
  api.get('/backup/export', authenticateToken, requireRole('superadmin', 'admin'), requireAdminPermission('canExportBackup', 'export backups'), asyncHandler(async (req: AuthRequest, res: Response) => {
    const rawPropertyId = req.query.propertyId;
    const propertyId = rawPropertyId ? Number(rawPropertyId) : undefined;

    if (rawPropertyId !== undefined && (typeof rawPropertyId !== 'string' || !/^[1-9]\d{0,14}$/.test(rawPropertyId))) {
      res.status(400).json({ error: 'propertyId must be a positive integer' });
      return;
    }
    if (propertyId !== undefined) {
      if (!verifyPropertyAccess(req, propertyId)) {
        res.status(403).json({ error: 'Access denied' });
        return;
      }
    }

    let scopedPropertyIds: number[] | undefined;
    if (propertyId !== undefined) {
      scopedPropertyIds = [propertyId];
    } else if (req.user!.role === 'admin') {
      scopedPropertyIds = getAdminPropertyIds(db, req.user!.id);
    }

    const { properties, rooms, beds, tenants, payments, expenses } = getBackupExportData(db, scopedPropertyIds);
    logAudit(
      req.user!.id,
      'EXPORT_BACKUP',
      scopedPropertyIds ? `Property IDs: ${scopedPropertyIds.join(',') || 'none'}` : 'All properties',
      req.ip,
    );

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'StayDesk';
    workbook.created = now();

    addStyledExcelSheet(
      workbook,
      'Properties',
      [
        { header: 'ID', key: 'id' },
        { header: 'Property Name', key: 'name' },
        { header: 'City', key: 'city' },
        { header: 'Address', key: 'address' },
        { header: 'Phone', key: 'phone' },
        { header: 'Email', key: 'email' },
        { header: 'UPI ID', key: 'upi_id' },
        { header: 'Bank Name', key: 'bank_account_name' },
        { header: 'Account No', key: 'bank_account_number' },
        { header: 'IFSC', key: 'bank_ifsc' },
        { header: 'Status', key: 'status' },
        { header: 'Created At', key: 'created_at' },
      ],
      properties
    );

    addStyledExcelSheet(
      workbook,
      'Rooms',
      [
        { header: 'ID', key: 'id' },
        { header: 'Property', key: 'property_name' },
        { header: 'Room No', key: 'room_number' },
        { header: 'Floor', key: 'floor' },
        { header: 'Capacity', key: 'capacity' },
        { header: 'Rent / Bed (INR)', key: 'rent_per_bed' },
        { header: 'Type', key: 'room_type' },
        { header: 'Attached Bath', key: 'has_bathroom_label' },
        { header: 'Created At', key: 'created_at' },
      ],
      rooms.map((r) => ({ ...r, has_bathroom_label: r.has_bathroom ? 'Yes' : 'No' }))
    );

    addStyledExcelSheet(
      workbook,
      'Beds',
      [
        { header: 'ID', key: 'id' },
        { header: 'Property', key: 'property_name' },
        { header: 'Room No', key: 'room_number' },
        { header: 'Bed', key: 'bed_number' },
        { header: 'Status', key: 'status' },
      ],
      beds
    );

    addStyledExcelSheet(
      workbook,
      'Tenants',
      [
        { header: 'ID', key: 'id' },
        { header: 'Property', key: 'property_name' },
        { header: 'Room No', key: 'room_number' },
        { header: 'Bed', key: 'bed_number' },
        { header: 'Name', key: 'name' },
        { header: 'Phone', key: 'phone' },
        { header: 'Email', key: 'email' },
        { header: 'ID Type', key: 'id_type' },
        { header: 'ID Ref', key: 'id_detail' },
        { header: 'Emergency Name', key: 'emergency_name' },
        { header: 'Emergency Phone', key: 'emergency_phone' },
        { header: 'Monthly Rent (INR)', key: 'rent' },
        { header: 'Deposit (INR)', key: 'deposit' },
        { header: 'Joined Date', key: 'joined_date' },
        { header: 'Checkout Date', key: 'checkout_date' },
        { header: 'Status', key: 'status' },
      ],
      tenants
    );

    addStyledExcelSheet(
      workbook,
      'Payments',
      [
        { header: 'ID', key: 'id' },
        { header: 'Property', key: 'property_name' },
        { header: 'Tenant', key: 'tenant_name' },
        { header: 'Period', key: 'period' },
        { header: 'Amount (INR)', key: 'amount' },
        { header: 'Date', key: 'date' },
        { header: 'Method', key: 'method' },
        { header: 'Reference', key: 'ref' },
        { header: 'Receipt No', key: 'receipt_no' },
        { header: 'Status', key: 'status' },
      ],
      payments
    );

    addStyledExcelSheet(
      workbook,
      'Expenses',
      [
        { header: 'ID', key: 'id' },
        { header: 'Property', key: 'property_name' },
        { header: 'Category', key: 'category' },
        { header: 'Amount (INR)', key: 'amount' },
        { header: 'Date', key: 'date' },
        { header: 'Note', key: 'note' },
        { header: 'Created At', key: 'created_at' },
      ],
      expenses
    );

    const fileTag = propertyId ? `property-${propertyId}` : 'all-properties';
    const fileName = `staydesk-backup-${fileTag}-${today()}.xlsx`;

    logAudit(req.user!.id, 'EXPORT_BACKUP', `Excel export (${propertyId ? `Property ID: ${propertyId}` : 'ALL'})`, req.ip);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    const buffer = await workbook.xlsx.writeBuffer();
    res.send(Buffer.from(buffer));
  }));
}
