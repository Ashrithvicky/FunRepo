import express, { type Request, type Response } from 'express';
import cors from 'cors';
import path from 'node:path';
import fs from 'node:fs';
import ExcelJS from 'exceljs';
import { db, initDb, logAudit } from './db.ts';
import {
  authenticateToken,
  comparePassword,
  DEFAULT_ADMIN_PERMISSIONS,
  generateToken,
  hashPassword,
  parseAdminPermissions,
  requireRole,
  verifyPropertyAccess,
  type AdminPermissions,
  type AuthRequest,
} from './auth.ts';
import { seedData } from './seed.ts';

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

// Initialize DB schema & Seed data if first run
initDb();
seedData();

// -------------------------------------------------------------
// Health Check
// -------------------------------------------------------------
app.get('/api/health', (req: Request, res: Response) => {
  res.json({ status: 'ok', name: 'StayDesk API', time: new Date().toISOString() });
});

// -------------------------------------------------------------
// Authentication Endpoints
// -------------------------------------------------------------
const handleSignIn = (req: Request, res: Response) => {
  const { email, password } = req.body;
  if (!email || !password) {
    res.status(400).json({ error: 'Email and password are required' });
    return;
  }

  const user = db.prepare('SELECT * FROM users WHERE LOWER(email) = LOWER(?)').get(email.trim()) as any;
  if (!user || !comparePassword(password, user.password_hash)) {
    res.status(401).json({ error: 'Invalid email or password' });
    return;
  }

  if (user.is_active === 0) {
    res.status(403).json({ error: 'Your account has been suspended. Please contact your Super Admin.' });
    return;
  }

  const permissions: AdminPermissions | undefined =
    user.role === 'superadmin'
      ? { ...DEFAULT_ADMIN_PERMISSIONS }
      : user.role === 'admin'
      ? parseAdminPermissions(user.permissions)
      : undefined;

  // Find tenant ID if tenant
  let tenantId: number | undefined;
  let propertyIds: number[] = [];

  if (user.role === 'tenant') {
    const tenantRow = db.prepare('SELECT id, property_id FROM tenants WHERE user_id = ?').get(user.id) as any;
    if (tenantRow) {
      tenantId = tenantRow.id;
      propertyIds = [tenantRow.property_id];
    }
  } else if (user.role === 'admin') {
    const props = db.prepare('SELECT id FROM properties WHERE admin_id = ?').all(user.id) as any[];
    propertyIds = props.map((p) => p.id);
  } else if (user.role === 'superadmin') {
    const props = db.prepare('SELECT id FROM properties ORDER BY id ASC').all() as any[];
    propertyIds = props.map((p) => p.id);
  }

  const token = generateToken({
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    tenantId,
    propertyIds,
    tokenVersion: user.token_version ?? 1,
    permissions,
  });

  logAudit(user.id, 'USER_SIGN_IN', `Role: ${user.role}`, req.ip);

  res.json({
    token,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      phone: user.phone,
      tenantId,
      propertyIds,
      is_active: user.is_active !== 0,
      permissions,
    },
  });
};

app.post('/api/auth/sign-in', handleSignIn);

app.post('/api/auth/admin-signup', (req: Request, res: Response) => {
  const { name, email, phone, password, requestedPropertyId } = req.body;
  if (!name || !email || !phone || !password) {
    res.status(400).json({ error: 'Name, email, contact number, and password are required' });
    return;
  }

  const trimmedEmail = String(email).trim().toLowerCase();
  const existingUser = db.prepare('SELECT id FROM users WHERE LOWER(email) = ?').get(trimmedEmail);
  if (existingUser) {
    res.status(409).json({ error: 'An account with this email already exists' });
    return;
  }

  const existingRequest = db
    .prepare('SELECT id, status FROM admin_signup_requests WHERE LOWER(email) = ?')
    .get(trimmedEmail) as { id: number; status: string } | undefined;

  if (existingRequest && existingRequest.status === 'pending') {
    res.status(409).json({ error: 'An admin access request for this email is already pending Super Admin approval' });
    return;
  }

  const passwordHash = hashPassword(String(password));
  const now = new Date().toISOString();

  if (existingRequest) {
    db.prepare(`
      UPDATE admin_signup_requests
      SET name = ?, phone = ?, password_hash = ?, requested_property_id = ?, status = 'pending', reviewer_note = NULL, assigned_property_id = NULL, created_at = ?, reviewed_at = NULL
      WHERE id = ?
    `).run(String(name).trim(), String(phone).trim(), passwordHash, requestedPropertyId ? String(requestedPropertyId).trim() : null, now, existingRequest.id);
    logAudit(null, 'ADMIN_SIGNUP_REQUEST', `Re-submitted admin request: ${trimmedEmail}`, req.ip);
    res.status(201).json({ id: existingRequest.id, message: 'Admin access request submitted for Super Admin approval' });
    return;
  }

  const result = db.prepare(`
    INSERT INTO admin_signup_requests (name, email, phone, password_hash, requested_property_id, status, created_at)
    VALUES (?, ?, ?, ?, ?, 'pending', ?)
  `).run(String(name).trim(), trimmedEmail, String(phone).trim(), passwordHash, requestedPropertyId ? String(requestedPropertyId).trim() : null, now);

  logAudit(null, 'ADMIN_SIGNUP_REQUEST', `Admin request: ${trimmedEmail}`, req.ip);
  res.status(201).json({ id: Number(result.lastInsertRowid), message: 'Admin access request submitted for Super Admin approval' });
});

app.get('/api/auth/me', authenticateToken, (req: AuthRequest, res: Response) => {
  const rawUser = db.prepare('SELECT id, name, email, role, phone, is_active, permissions FROM users WHERE id = ?').get(req.user!.id) as any;
  if (!rawUser) {
    res.status(404).json({ error: 'User not found' });
    return;
  }

  const user = {
    id: rawUser.id,
    name: rawUser.name,
    email: rawUser.email,
    role: rawUser.role,
    phone: rawUser.phone,
    is_active: rawUser.is_active !== 0,
    permissions:
      rawUser.role === 'superadmin'
        ? { ...DEFAULT_ADMIN_PERMISSIONS }
        : rawUser.role === 'admin'
        ? parseAdminPermissions(rawUser.permissions)
        : undefined,
  };

  let tenantDetails: any = null;
  let properties: any[] = [];

  if (user.role === 'tenant') {
    tenantDetails = db.prepare(`
      SELECT t.*, r.room_number, b.bed_number, p.name as property_name, p.address as property_address
      FROM tenants t
      JOIN rooms r ON t.room_id = r.id
      JOIN beds b ON t.bed_id = b.id
      JOIN properties p ON t.property_id = p.id
      WHERE t.user_id = ?
    `).get(user.id);
  } else if (user.role === 'admin') {
    properties = (db.prepare('SELECT * FROM properties WHERE admin_id = ? ORDER BY id ASC').all(user.id) as any[]).map((p) => ({
      ...p,
      sharing_rents: getSharingRentsForProperty(p.id),
    }));
  } else if (user.role === 'superadmin') {
    properties = (db.prepare('SELECT * FROM properties ORDER BY id ASC').all() as any[]).map((p) => ({
      ...p,
      sharing_rents: getSharingRentsForProperty(p.id),
    }));
  }

  res.json({
    user,
    tenantDetails,
    properties,
  });
});

function getSharingRentsForProperty(propertyId: number) {
  const roomGroups = db
    .prepare(
      `SELECT capacity, COUNT(*) as room_count, MIN(rent_per_bed) as current_rent
       FROM rooms
       WHERE property_id = ?
       GROUP BY capacity
       ORDER BY capacity ASC`
    )
    .all(propertyId) as Array<{ capacity: number; room_count: number; current_rent: number }>;

  const savedRows = db
    .prepare(
      `SELECT capacity, rent_per_bed
       FROM property_sharing_rents
       WHERE property_id = ?
       ORDER BY capacity ASC`
    )
    .all(propertyId) as Array<{ capacity: number; rent_per_bed: number }>;

  const merged = new Map<number, { capacity: number; rent_per_bed: number; room_count: number }>();
  for (const r of roomGroups) {
    merged.set(r.capacity, {
      capacity: r.capacity,
      rent_per_bed: Number(r.current_rent) || 0,
      room_count: Number(r.room_count) || 0,
    });
  }
  for (const s of savedRows) {
    const existing = merged.get(s.capacity);
    merged.set(s.capacity, {
      capacity: s.capacity,
      rent_per_bed: Number(s.rent_per_bed) || 0,
      room_count: existing ? existing.room_count : 0,
    });
  }

  return Array.from(merged.values()).sort((a, b) => a.capacity - b.capacity);
}

function assignPropertyToAdminOneToOne(propertyId: number | null, adminId: number | null) {
  if (adminId !== null) {
    db.prepare('UPDATE properties SET admin_id = NULL WHERE admin_id = ?').run(adminId);
  }
  if (propertyId !== null) {
    db.prepare('UPDATE properties SET admin_id = ? WHERE id = ?').run(adminId, propertyId);
  }
}

// -------------------------------------------------------------
// Properties Endpoints
// -------------------------------------------------------------
app.get('/api/properties', authenticateToken, (req: AuthRequest, res: Response) => {
  let list: any[];
  if (req.user!.role === 'superadmin') {
    list = db.prepare(`
      SELECT p.*, u.name as admin_name, u.email as admin_email, u.is_active as admin_active,
        (SELECT COUNT(*) FROM rooms r WHERE r.property_id = p.id) as room_count,
        (SELECT COUNT(*) FROM tenants t WHERE t.property_id = p.id AND t.status = 'active') as active_tenants
      FROM properties p
      LEFT JOIN users u ON p.admin_id = u.id
      ORDER BY CASE WHEN p.status = 'active' THEN 0 ELSE 1 END, p.id ASC
    `).all();
  } else if (req.user!.role === 'admin') {
    list = db.prepare(`
      SELECT p.*,
        (SELECT COUNT(*) FROM rooms r WHERE r.property_id = p.id) as room_count,
        (SELECT COUNT(*) FROM tenants t WHERE t.property_id = p.id AND t.status = 'active') as active_tenants
      FROM properties p
      WHERE p.admin_id = ?
      ORDER BY p.id ASC
    `).all(req.user!.id);
  } else {
    const tenantRow = db.prepare('SELECT property_id FROM tenants WHERE user_id = ?').get(req.user!.id) as any;
    if (!tenantRow) {
      res.json([]);
      return;
    }
    list = db.prepare('SELECT * FROM properties WHERE id = ?').all(tenantRow.property_id);
  }

  const enriched = list.map((p) => ({
    ...p,
    sharing_rents: getSharingRentsForProperty(p.id),
  }));
  res.json(enriched);
});

app.post('/api/properties', authenticateToken, requireRole('superadmin'), (req: AuthRequest, res: Response) => {
  const {
    name,
    address,
    city,
    phone,
    email,
    upi_id,
    bank_account_name,
    bank_account_number,
    bank_ifsc,
    adminId,
  } = req.body;
  if (!name || !String(name).trim()) {
    res.status(400).json({ error: 'Property name is required' });
    return;
  }

  const parsedAdminId = adminId ? Number(adminId) : null;
  if (parsedAdminId !== null) {
    const targetAdmin = db.prepare("SELECT id FROM users WHERE id = ? AND role = 'admin'").get(parsedAdminId);
    if (!targetAdmin) {
      res.status(400).json({ error: 'Selected Admin account does not exist' });
      return;
    }
  }

  try {
    if (parsedAdminId !== null) {
      db.prepare('UPDATE properties SET admin_id = NULL WHERE admin_id = ?').run(parsedAdminId);
    }
    const stmt = db.prepare(`
      INSERT INTO properties (
        name, address, city, phone, email, upi_id,
        bank_account_name, bank_account_number, bank_ifsc,
        status, admin_id, created_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)
    `);
    const result = stmt.run(
      String(name).trim(),
      address ? String(address).trim() : '',
      city ? String(city).trim() : '',
      phone ? String(phone).trim() : '',
      email ? String(email).trim() : '',
      upi_id ? String(upi_id).trim() : '',
      bank_account_name ? String(bank_account_name).trim() : '',
      bank_account_number ? String(bank_account_number).trim() : '',
      bank_ifsc ? String(bank_ifsc).trim().toUpperCase() : '',
      parsedAdminId,
      new Date().toISOString()
    );
    logAudit(req.user!.id, 'CREATE_PROPERTY', `Property: ${name}`, req.ip);
    res.status(201).json({ id: Number(result.lastInsertRowid), message: 'Property created successfully' });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.put('/api/properties/:id', authenticateToken, requireRole('superadmin'), (req: AuthRequest, res: Response) => {
  const propertyId = Number(req.params.id);
  const existing = db.prepare('SELECT id FROM properties WHERE id = ?').get(propertyId);
  if (!existing) {
    res.status(404).json({ error: 'Property not found' });
    return;
  }

  const {
    name,
    address,
    city,
    phone,
    email,
    upi_id,
    bank_account_name,
    bank_account_number,
    bank_ifsc,
    adminId,
  } = req.body;

  if (!name || !String(name).trim()) {
    res.status(400).json({ error: 'Property name is required' });
    return;
  }

  const hasAdminField = Object.prototype.hasOwnProperty.call(req.body, 'adminId');
  const parsedAdminId = adminId ? Number(adminId) : null;
  if (hasAdminField && parsedAdminId !== null) {
    const targetAdmin = db.prepare("SELECT id FROM users WHERE id = ? AND role = 'admin'").get(parsedAdminId);
    if (!targetAdmin) {
      res.status(400).json({ error: 'Selected Admin account does not exist' });
      return;
    }
  }

  db.prepare(`
    UPDATE properties
    SET name = ?, address = ?, city = ?, phone = ?, email = ?, upi_id = ?,
        bank_account_name = ?, bank_account_number = ?, bank_ifsc = ?
    WHERE id = ?
  `).run(
    String(name).trim(),
    address ? String(address).trim() : '',
    city ? String(city).trim() : '',
    phone ? String(phone).trim() : '',
    email ? String(email).trim() : '',
    upi_id ? String(upi_id).trim() : '',
    bank_account_name ? String(bank_account_name).trim() : '',
    bank_account_number ? String(bank_account_number).trim() : '',
    bank_ifsc ? String(bank_ifsc).trim().toUpperCase() : '',
    propertyId
  );

  if (hasAdminField) {
    assignPropertyToAdminOneToOne(propertyId, parsedAdminId);
  }

  logAudit(req.user!.id, 'UPDATE_PROPERTY', `Updated property ID ${propertyId}`, req.ip);
  res.json({ message: 'Property updated successfully' });
});

app.post('/api/properties/:id/archive', authenticateToken, requireRole('superadmin'), (req: AuthRequest, res: Response) => {
  const propertyId = Number(req.params.id);
  const existing = db.prepare('SELECT id, name FROM properties WHERE id = ?').get(propertyId) as any;
  if (!existing) {
    res.status(404).json({ error: 'Property not found' });
    return;
  }

  db.prepare("UPDATE properties SET status = 'archived' WHERE id = ?").run(propertyId);
  logAudit(req.user!.id, 'ARCHIVE_PROPERTY', `Archived ${existing.name}`, req.ip);
  res.json({ message: `${existing.name} archived successfully` });
});

app.post('/api/properties/:id/restore', authenticateToken, requireRole('superadmin'), (req: AuthRequest, res: Response) => {
  const propertyId = Number(req.params.id);
  const existing = db.prepare('SELECT id, name FROM properties WHERE id = ?').get(propertyId) as any;
  if (!existing) {
    res.status(404).json({ error: 'Property not found' });
    return;
  }

  db.prepare("UPDATE properties SET status = 'active' WHERE id = ?").run(propertyId);
  logAudit(req.user!.id, 'RESTORE_PROPERTY', `Restored ${existing.name}`, req.ip);
  res.json({ message: `${existing.name} restored successfully` });
});

app.get('/api/superadmin/properties/:id/sharing-rents', authenticateToken, requireRole('superadmin'), (req: AuthRequest, res: Response) => {
  const propertyId = Number(req.params.id);
  const existing = db.prepare('SELECT id FROM properties WHERE id = ?').get(propertyId);
  if (!existing) {
    res.status(404).json({ error: 'Property not found' });
    return;
  }
  res.json(getSharingRentsForProperty(propertyId));
});

app.put('/api/superadmin/properties/:id/sharing-rents', authenticateToken, requireRole('superadmin'), (req: AuthRequest, res: Response) => {
  const propertyId = Number(req.params.id);
  const existing = db.prepare('SELECT id, name FROM properties WHERE id = ?').get(propertyId) as any;
  if (!existing) {
    res.status(404).json({ error: 'Property not found' });
    return;
  }

  const rates = Array.isArray(req.body?.rates) ? req.body.rates : [];
  const normalized: Array<{ capacity: number; rentPerBed: number }> = [];
  for (const item of rates) {
    const cap = Number(item?.capacity);
    const rent = Number(item?.rentPerBed);
    if (!Number.isInteger(cap) || cap < 1 || cap > 12 || !Number.isFinite(rent) || rent < 0) {
      res.status(400).json({ error: 'Each sharing type must have a valid capacity (1-12) and non-negative rent amount.' });
      return;
    }
    normalized.push({ capacity: cap, rentPerBed: rent });
  }

  const now = new Date().toISOString();
  db.exec('BEGIN IMMEDIATE;');
  try {
    const upsertStmt = db.prepare(`
      INSERT INTO property_sharing_rents (property_id, capacity, rent_per_bed, updated_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(property_id, capacity)
      DO UPDATE SET rent_per_bed = excluded.rent_per_bed, updated_at = excluded.updated_at
    `);
    const updateRoomsStmt = db.prepare(
      'UPDATE rooms SET rent_per_bed = ? WHERE property_id = ? AND capacity = ?'
    );

    for (const rate of normalized) {
      upsertStmt.run(propertyId, rate.capacity, rate.rentPerBed, now);
      updateRoomsStmt.run(rate.rentPerBed, propertyId, rate.capacity);
    }

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  logAudit(req.user!.id, 'UPDATE_SHARING_RENTS', `Updated sharing-type rents for ${existing.name}`, req.ip);
  res.json({
    sharing_rents: getSharingRentsForProperty(propertyId),
    message: `Sharing-type rents updated for ${existing.name}`,
  });
});

// -------------------------------------------------------------
// Rooms & Beds Endpoints
// -------------------------------------------------------------
app.get('/api/properties/:propertyId/rooms', authenticateToken, (req: AuthRequest, res: Response) => {
  const propertyId = Number(req.params.propertyId);
  if (!verifyPropertyAccess(req, propertyId)) {
    res.status(403).json({ error: 'Access denied to this property' });
    return;
  }

  const rooms = db.prepare(`
    SELECT r.*
    FROM rooms r
    WHERE r.property_id = ?
    ORDER BY r.floor ASC, r.room_number ASC
  `).all(propertyId) as any[];

  const bedsStmt = db.prepare(`
    SELECT b.*, t.id as tenant_id, t.name as tenant_name, t.phone as tenant_phone, t.status as tenant_status
    FROM beds b
    LEFT JOIN tenants t ON t.bed_id = b.id AND t.status = 'active'
    WHERE b.room_id = ?
    ORDER BY b.bed_number ASC
  `);

  const enrichedRooms = rooms.map((room) => {
    const beds = bedsStmt.all(room.id) as any[];
    const occupiedCount = beds.filter((b) => b.status === 'occupied').length;
    return {
      ...room,
      occupied: occupiedCount,
      vacant: room.capacity - occupiedCount,
      beds,
    };
  });

  res.json(enrichedRooms);
});

app.post('/api/properties/:propertyId/rooms', authenticateToken, requireRole('superadmin', 'admin'), (req: AuthRequest, res: Response) => {
  const propertyId = Number(req.params.propertyId);
  if (!verifyPropertyAccess(req, propertyId, { write: true })) {
    res.status(403).json({ error: 'Access denied or property is archived' });
    return;
  }

  const { roomNumber, floor, capacity, rentPerBed, roomType, hasBathroom } = req.body;
  if (!roomNumber || !capacity) {
    res.status(400).json({ error: 'Room number and capacity are required' });
    return;
  }

  try {
    const cap = Math.max(1, Math.min(12, Number(capacity)));
    const configuredRate = db
      .prepare('SELECT rent_per_bed FROM property_sharing_rents WHERE property_id = ? AND capacity = ?')
      .get(propertyId, cap) as { rent_per_bed: number } | undefined;
    const effectiveRent =
      rentPerBed !== undefined && rentPerBed !== null && rentPerBed !== ''
        ? Number(rentPerBed)
        : configuredRate?.rent_per_bed ?? 6000;

    const roomStmt = db.prepare(`
      INSERT INTO rooms (property_id, room_number, floor, capacity, rent_per_bed, room_type, has_bathroom, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const roomRes = roomStmt.run(
      propertyId,
      String(roomNumber).trim(),
      Number(floor) || 1,
      cap,
      effectiveRent,
      roomType || 'Non-AC',
      hasBathroom ? 1 : 0,
      new Date().toISOString()
    );
    const roomId = Number(roomRes.lastInsertRowid);

    db.prepare(`
      INSERT OR IGNORE INTO property_sharing_rents (property_id, capacity, rent_per_bed, updated_at)
      VALUES (?, ?, ?, ?)
    `).run(propertyId, cap, effectiveRent, new Date().toISOString());

    // Automatically create beds A, B, C...
    const bedLetters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L'];
    const bedStmt = db.prepare('INSERT INTO beds (room_id, bed_number, status) VALUES (?, ?, ?)');
    for (let i = 0; i < cap; i++) {
      bedStmt.run(roomId, bedLetters[i], 'vacant');
    }

    logAudit(req.user!.id, 'CREATE_ROOM', `Room ${roomNumber} (capacity: ${cap})`, req.ip);
    res.status(201).json({ id: roomId, message: 'Room created successfully with beds' });
  } catch (err: any) {
    res.status(400).json({ error: err.message.includes('UNIQUE') ? 'Room number already exists in this property' : err.message });
  }
});

app.delete('/api/rooms/:id', authenticateToken, requireRole('superadmin', 'admin'), (req: AuthRequest, res: Response) => {
  const roomId = Number(req.params.id);
  const room = db.prepare('SELECT property_id, room_number, capacity FROM rooms WHERE id = ?').get(roomId) as any;
  if (!room) {
    res.status(404).json({ error: 'Room not found' });
    return;
  }

  if (!verifyPropertyAccess(req, room.property_id, { write: true })) {
    res.status(403).json({ error: 'Access denied or property is archived' });
    return;
  }

  const activeTenants = db.prepare('SELECT COUNT(*) as count FROM tenants WHERE room_id = ? AND status = \'active\'').get(roomId) as any;
  if (activeTenants.count > 0) {
    res.status(400).json({ error: 'Cannot delete room while active tenants are staying in it. Please relocate or check out tenants first.' });
    return;
  }

  db.prepare('DELETE FROM rooms WHERE id = ?').run(roomId);
  const remainingSameCap = db
    .prepare('SELECT COUNT(*) as count FROM rooms WHERE property_id = ? AND capacity = ?')
    .get(room.property_id, room.capacity) as { count: number };
  if (remainingSameCap.count === 0) {
    db.prepare('DELETE FROM property_sharing_rents WHERE property_id = ? AND capacity = ?').run(room.property_id, room.capacity);
  }
  logAudit(req.user!.id, 'DELETE_ROOM', `Room ${room.room_number}`, req.ip);
  res.json({ message: 'Room deleted successfully' });
});

// -------------------------------------------------------------
// Tenants Endpoints
// -------------------------------------------------------------
app.get('/api/properties/:propertyId/tenants', authenticateToken, (req: AuthRequest, res: Response) => {
  const propertyId = Number(req.params.propertyId);
  if (!verifyPropertyAccess(req, propertyId)) {
    res.status(403).json({ error: 'Access denied' });
    return;
  }

  const status = req.query.status as string; // 'active', 'checkedout', 'all'
  const search = (req.query.q as string || '').trim().toLowerCase();

  let query = `
    SELECT t.*, r.room_number, b.bed_number,
      (SELECT COALESCE(SUM(p.amount), 0) FROM payments p WHERE p.tenant_id = t.id AND p.period = strftime('%Y-%m', 'now')) as current_month_paid
    FROM tenants t
    JOIN rooms r ON t.room_id = r.id
    JOIN beds b ON t.bed_id = b.id
    WHERE t.property_id = ?
  `;
  const params: any[] = [propertyId];

  if (status === 'active') {
    query += ` AND t.status = 'active'`;
  } else if (status === 'checkedout') {
    query += ` AND t.status = 'checkedout'`;
  }

  query += ` ORDER BY t.status ASC, r.room_number ASC, b.bed_number ASC`;

  let tenants = db.prepare(query).all(...params) as any[];

  if (search) {
    tenants = tenants.filter(
      (t) =>
        t.name.toLowerCase().includes(search) ||
        t.phone.toLowerCase().includes(search) ||
        t.room_number.toLowerCase().includes(search) ||
        (t.email && t.email.toLowerCase().includes(search)) ||
        (t.id_detail && t.id_detail.toLowerCase().includes(search))
    );
  }

  res.json(tenants);
});

app.post('/api/properties/:propertyId/tenants', authenticateToken, requireRole('superadmin', 'admin'), (req: AuthRequest, res: Response) => {
  const propertyId = Number(req.params.propertyId);
  if (!verifyPropertyAccess(req, propertyId, { write: true })) {
    res.status(403).json({ error: 'Access denied or property is archived' });
    return;
  }

  const {
    name,
    phone,
    email,
    roomId,
    bedId,
    rent,
    deposit,
    joinedDate,
    idType,
    idDetail,
    emergencyName,
    emergencyPhone,
    shareContact,
    createPortalAccount,
  } = req.body;

  if (!name || !phone || !roomId || !bedId || !rent || !joinedDate) {
    res.status(400).json({ error: 'Name, phone, room, bed, rent and joined date are required' });
    return;
  }

  const targetRoom = db.prepare('SELECT id, rent_per_bed FROM rooms WHERE id = ? AND property_id = ?').get(roomId, propertyId) as any;
  if (!targetRoom) {
    res.status(404).json({ error: 'Selected room not found in this property' });
    return;
  }

  // Check bed availability
  const bed = db.prepare('SELECT status, bed_number FROM beds WHERE id = ? AND room_id = ?').get(bedId, roomId) as any;
  if (!bed || bed.status !== 'vacant') {
    res.status(400).json({ error: 'Selected bed is already occupied or unavailable' });
    return;
  }

  // Optional user account for tenant portal
  let userId: number | null = null;
  if (createPortalAccount || email) {
    const userEmail = (email || `${phone.replace(/\D/g, '')}@staydesk.in`).trim().toLowerCase();
    const existing = db.prepare('SELECT id FROM users WHERE LOWER(email) = LOWER(?)').get(userEmail) as any;
    if (existing) {
      userId = existing.id;
    } else {
      const defaultPass = hashPassword('Tenant@123');
      const uRes = db.prepare(`
        INSERT INTO users (name, email, password_hash, role, phone, created_at)
        VALUES (?, ?, ?, 'tenant', ?, ?)
      `).run(name.trim(), userEmail, defaultPass, phone.trim(), new Date().toISOString());
      userId = Number(uRes.lastInsertRowid);
    }
  }

  try {
    const tStmt = db.prepare(`
      INSERT INTO tenants (
        user_id, property_id, room_id, bed_id, name, phone, email,
        id_type, id_detail, emergency_name, emergency_phone, share_contact,
        rent, deposit, joined_date, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)
    `);

    const tRes = tStmt.run(
      userId,
      propertyId,
      roomId,
      bedId,
      name.trim(),
      phone.trim(),
      email ? email.trim() : null,
      idType || 'Not recorded',
      idDetail ? idDetail.trim() : '',
      emergencyName ? emergencyName.trim() : '',
      emergencyPhone ? emergencyPhone.trim() : '',
      shareContact ? 1 : 0,
      Number(rent),
      Number(deposit) || 0,
      joinedDate,
      new Date().toISOString()
    );

    // Update bed status to occupied
    db.prepare('UPDATE beds SET status = \'occupied\' WHERE id = ?').run(bedId);

    logAudit(req.user!.id, 'ADD_TENANT', `Tenant ${name} assigned to Bed ${bed.bed_number}`, req.ip);
    res.status(201).json({ id: Number(tRes.lastInsertRowid), message: 'Tenant added and assigned successfully' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/tenants/:id', authenticateToken, requireRole('superadmin', 'admin'), (req: AuthRequest, res: Response) => {
  const tenantId = Number(req.params.id);
  const tenant = db.prepare('SELECT * FROM tenants WHERE id = ?').get(tenantId) as any;
  if (!tenant) {
    res.status(404).json({ error: 'Tenant not found' });
    return;
  }

  if (!verifyPropertyAccess(req, tenant.property_id, { write: true })) {
    res.status(403).json({ error: 'Access denied or property is archived' });
    return;
  }

  const {
    name,
    phone,
    email,
    rent,
    deposit,
    idType,
    idDetail,
    emergencyName,
    emergencyPhone,
    shareContact,
  } = req.body;

  db.prepare(`
    UPDATE tenants
    SET name = ?, phone = ?, email = ?, rent = ?, deposit = ?,
        id_type = ?, id_detail = ?, emergency_name = ?, emergency_phone = ?, share_contact = ?
    WHERE id = ?
  `).run(
    name.trim(),
    phone.trim(),
    email ? email.trim() : null,
    Number(rent),
    Number(deposit) || 0,
    idType || 'Not recorded',
    idDetail ? idDetail.trim() : '',
    emergencyName ? emergencyName.trim() : '',
    emergencyPhone ? emergencyPhone.trim() : '',
    shareContact ? 1 : 0,
    tenantId
  );

  logAudit(req.user!.id, 'UPDATE_TENANT', `Tenant ID ${tenantId} updated`, req.ip);
  res.json({ message: 'Tenant updated successfully' });
});

app.post('/api/tenants/:id/checkout', authenticateToken, requireRole('superadmin', 'admin'), (req: AuthRequest, res: Response) => {
  const tenantId = Number(req.params.id);
  const tenant = db.prepare('SELECT * FROM tenants WHERE id = ?').get(tenantId) as any;
  if (!tenant || tenant.status !== 'active') {
    res.status(404).json({ error: 'Active tenant not found' });
    return;
  }

  if (!verifyPropertyAccess(req, tenant.property_id, { write: true })) {
    res.status(403).json({ error: 'Access denied or property is archived' });
    return;
  }

  const checkoutDate = req.body.checkoutDate || new Date().toISOString().slice(0, 10);

  // Free the bed
  db.prepare('UPDATE beds SET status = \'vacant\' WHERE id = ?').run(tenant.bed_id);

  // Update tenant status
  db.prepare('UPDATE tenants SET status = \'checkedout\', checkout_date = ? WHERE id = ?').run(checkoutDate, tenantId);

  logAudit(req.user!.id, 'CHECKOUT_TENANT', `Checked out ${tenant.name}`, req.ip);
  res.json({ message: 'Tenant checked out and bed freed successfully' });
});

app.post('/api/tenants/:id/restore', authenticateToken, requireRole('superadmin', 'admin'), (req: AuthRequest, res: Response) => {
  const tenantId = Number(req.params.id);
  const tenant = db.prepare('SELECT * FROM tenants WHERE id = ?').get(tenantId) as any;
  if (!tenant || tenant.status !== 'checkedout') {
    res.status(404).json({ error: 'Checked out tenant not found' });
    return;
  }

  if (!verifyPropertyAccess(req, tenant.property_id, { write: true })) {
    res.status(403).json({ error: 'Access denied or property is archived' });
    return;
  }

  // Check if bed is available
  const bed = db.prepare('SELECT status FROM beds WHERE id = ?').get(tenant.bed_id) as any;
  if (!bed || bed.status !== 'vacant') {
    res.status(400).json({ error: 'Original bed is no longer vacant. Edit tenant to assign a new room/bed before restoring.' });
    return;
  }

  db.prepare('UPDATE beds SET status = \'occupied\' WHERE id = ?').run(tenant.bed_id);
  db.prepare('UPDATE tenants SET status = \'active\', checkout_date = NULL WHERE id = ?').run(tenantId);

  logAudit(req.user!.id, 'RESTORE_TENANT', `Restored ${tenant.name}`, req.ip);
  res.json({ message: 'Tenant restored successfully' });
});

// -------------------------------------------------------------
// Payments & Receipts Endpoints
// -------------------------------------------------------------
app.get('/api/properties/:propertyId/payments', authenticateToken, (req: AuthRequest, res: Response) => {
  const propertyId = Number(req.params.propertyId);
  if (!verifyPropertyAccess(req, propertyId)) {
    res.status(403).json({ error: 'Access denied' });
    return;
  }

  const period = req.query.period as string;
  let query = `
    SELECT p.*, t.name as tenant_name, t.phone as tenant_phone, r.room_number, b.bed_number
    FROM payments p
    JOIN tenants t ON p.tenant_id = t.id
    JOIN rooms r ON t.room_id = r.id
    JOIN beds b ON t.bed_id = b.id
    WHERE p.property_id = ?
  `;
  const params: any[] = [propertyId];

  if (period) {
    query += ` AND p.period = ?`;
    params.push(period);
  }

  query += ` ORDER BY p.date DESC, p.id DESC`;

  const rows = db.prepare(query).all(...params);
  res.json(rows);
});

app.get('/api/payments/:id/receipt', authenticateToken, (req: AuthRequest, res: Response) => {
  const paymentId = Number(req.params.id);
  const payment = db.prepare(`
    SELECT p.*, t.name as tenant_name, t.phone as tenant_phone, t.rent as monthly_rent,
           r.room_number, b.bed_number, pr.name as property_name, pr.address as property_address,
           pr.city as property_city
    FROM payments p
    JOIN tenants t ON p.tenant_id = t.id
    JOIN rooms r ON t.room_id = r.id
    JOIN beds b ON t.bed_id = b.id
    JOIN properties pr ON p.property_id = pr.id
    WHERE p.id = ?
  `).get(paymentId) as any;

  if (!payment) {
    res.status(404).json({ error: 'Receipt not found' });
    return;
  }

  if (!verifyPropertyAccess(req, payment.property_id)) {
    res.status(403).json({ error: 'Access denied' });
    return;
  }

  res.json(payment);
});

// -------------------------------------------------------------
// Reminders Endpoints
// -------------------------------------------------------------
app.get('/api/properties/:propertyId/reminders', authenticateToken, (req: AuthRequest, res: Response) => {
  const propertyId = Number(req.params.propertyId);
  if (!verifyPropertyAccess(req, propertyId)) {
    res.status(403).json({ error: 'Access denied' });
    return;
  }

  const period = (req.query.period as string) || new Date().toISOString().slice(0, 7);

  const activeTenants = db.prepare(`
    SELECT t.id, t.name, t.phone, t.rent, r.room_number, b.bed_number, pr.name as property_name,
      (SELECT COALESCE(SUM(p.amount), 0) FROM payments p WHERE p.tenant_id = t.id AND p.period = ?) as paid_amount
    FROM tenants t
    JOIN rooms r ON t.room_id = r.id
    JOIN beds b ON t.bed_id = b.id
    JOIN properties pr ON t.property_id = pr.id
    WHERE t.property_id = ? AND t.status = 'active'
    ORDER BY r.room_number ASC
  `).all(period, propertyId) as any[];

  const list = activeTenants.map((t) => {
    const balance = Math.max(0, t.rent - t.paid_amount);
    const digits = t.phone.replace(/\D/g, '');
    const cleanPhone = digits.startsWith('91') ? digits : `91${digits}`;
    const text = `Hi ${t.name}, this is a friendly reminder that ₹${balance} rent is pending for ${period} for Room ${t.room_number} (${t.property_name}). Kindly clear the dues or reach out if already paid. Thank you!`;
    const waUrl = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(text)}`;

    return {
      ...t,
      balance,
      isFullyPaid: balance === 0,
      whatsappUrl: waUrl,
      reminderText: text,
    };
  });

  res.json(list);
});

// -------------------------------------------------------------
// Expenses Endpoints
// -------------------------------------------------------------
app.get('/api/properties/:propertyId/expenses', authenticateToken, (req: AuthRequest, res: Response) => {
  const propertyId = Number(req.params.propertyId);
  if (!verifyPropertyAccess(req, propertyId)) {
    res.status(403).json({ error: 'Access denied' });
    return;
  }

  const period = req.query.period as string;
  let query = 'SELECT * FROM expenses WHERE property_id = ?';
  const params: any[] = [propertyId];

  if (period) {
    query += ` AND strftime('%Y-%m', date) = ?`;
    params.push(period);
  }

  query += ' ORDER BY date DESC, id DESC';
  const rows = db.prepare(query).all(...params);
  res.json(rows);
});

app.post('/api/properties/:propertyId/expenses', authenticateToken, requireRole('superadmin', 'admin'), (req: AuthRequest, res: Response) => {
  const propertyId = Number(req.params.propertyId);
  if (!verifyPropertyAccess(req, propertyId, { write: true })) {
    res.status(403).json({ error: 'Access denied or property is archived' });
    return;
  }

  const { category, amount, date, note } = req.body;
  if (!category || !amount || !date || !note) {
    res.status(400).json({ error: 'Category, amount, date, and note are required' });
    return;
  }

  const stmt = db.prepare(`
    INSERT INTO expenses (property_id, category, amount, date, note, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const result = stmt.run(propertyId, category, Number(amount), date, note.trim(), new Date().toISOString());

  logAudit(req.user!.id, 'ADD_EXPENSE', `${category}: ₹${amount} (${note})`, req.ip);
  res.status(201).json({ id: Number(result.lastInsertRowid), message: 'Expense recorded' });
});

app.delete('/api/expenses/:id', authenticateToken, requireRole('superadmin', 'admin'), (req: AuthRequest, res: Response) => {
  const expenseId = Number(req.params.id);
  const expense = db.prepare('SELECT property_id, category, amount FROM expenses WHERE id = ?').get(expenseId) as any;
  if (!expense) {
    res.status(404).json({ error: 'Expense not found' });
    return;
  }

  if (!verifyPropertyAccess(req, expense.property_id, { write: true })) {
    res.status(403).json({ error: 'Access denied or property is archived' });
    return;
  }

  db.prepare('DELETE FROM expenses WHERE id = ?').run(expenseId);
  logAudit(req.user!.id, 'DELETE_EXPENSE', `Deleted ${expense.category} expense of ₹${expense.amount}`, req.ip);
  res.json({ message: 'Expense deleted' });
});

// -------------------------------------------------------------
// Financial Summary & Reports
// -------------------------------------------------------------
app.get('/api/properties/:propertyId/reports/summary', authenticateToken, (req: AuthRequest, res: Response) => {
  const propertyId = Number(req.params.propertyId);
  if (!verifyPropertyAccess(req, propertyId)) {
    res.status(403).json({ error: 'Access denied' });
    return;
  }

  const period = (req.query.period as string) || new Date().toISOString().slice(0, 7);

  const activeTenants = db.prepare(`
    SELECT id, rent, deposit
    FROM tenants
    WHERE property_id = ? AND status = 'active'
  `).all(propertyId) as any[];

  const expectedRent = activeTenants.reduce((s, t) => s + (t.rent || 0), 0);
  const totalDeposits = activeTenants.reduce((s, t) => s + (t.deposit || 0), 0);

  const payments = db.prepare(`
    SELECT COALESCE(SUM(amount), 0) as collected
    FROM payments
    WHERE property_id = ? AND period = ?
  `).get(propertyId, period) as any;
  const collectedRent = payments?.collected || 0;

  // Outstanding rent per active tenant
  const tenantPaidRows = db.prepare(`
    SELECT tenant_id, COALESCE(SUM(amount), 0) as paid
    FROM payments
    WHERE property_id = ? AND period = ?
    GROUP BY tenant_id
  `).all(propertyId, period) as any[];

  const paidMap = new Map<number, number>();
  tenantPaidRows.forEach((r) => paidMap.set(r.tenant_id, r.paid));

  let outstandingRent = 0;
  for (const t of activeTenants) {
    const paid = paidMap.get(t.id) || 0;
    outstandingRent += Math.max(0, t.rent - paid);
  }

  const expenseRows = db.prepare(`
    SELECT category, COALESCE(SUM(amount), 0) as cat_total
    FROM expenses
    WHERE property_id = ? AND strftime('%Y-%m', date) = ?
    GROUP BY category
  `).all(propertyId, period) as any[];

  const totalExpenses = expenseRows.reduce((s, e) => s + (e.cat_total || 0), 0);
  const netCashFlow = collectedRent - totalExpenses;

  // Occupancy metrics
  const beds = db.prepare(`
    SELECT COUNT(*) as total_beds,
           SUM(CASE WHEN b.status = 'occupied' THEN 1 ELSE 0 END) as occupied_beds
    FROM beds b
    JOIN rooms r ON b.room_id = r.id
    WHERE r.property_id = ?
  `).get(propertyId) as any;

  const totalBeds = beds?.total_beds || 0;
  const occupiedBeds = beds?.occupied_beds || 0;
  const occupancyRate = totalBeds > 0 ? Math.round((occupiedBeds / totalBeds) * 100) : 0;

  res.json({
    period,
    expectedRent,
    collectedRent,
    outstandingRent,
    totalExpenses,
    netCashFlow,
    totalDeposits,
    totalBeds,
    occupiedBeds,
    vacantBeds: totalBeds - occupiedBeds,
    occupancyRate,
    expenseBreakdown: expenseRows,
  });
});

// -------------------------------------------------------------
// Complaints / Maintenance Endpoints
// -------------------------------------------------------------
app.get('/api/properties/:propertyId/complaints', authenticateToken, (req: AuthRequest, res: Response) => {
  const propertyId = Number(req.params.propertyId);
  if (!verifyPropertyAccess(req, propertyId)) {
    res.status(403).json({ error: 'Access denied' });
    return;
  }

  const list = db.prepare(`
    SELECT c.*, t.name as tenant_name, t.phone as tenant_phone, r.room_number
    FROM complaints c
    JOIN tenants t ON c.tenant_id = t.id
    JOIN rooms r ON t.room_id = r.id
    WHERE c.property_id = ?
    ORDER BY c.status ASC, c.created_at DESC
  `).all(propertyId);

  res.json(list);
});

app.put('/api/complaints/:id/status', authenticateToken, requireRole('superadmin', 'admin'), (req: AuthRequest, res: Response) => {
  const complaintId = Number(req.params.id);
  const complaint = db.prepare('SELECT id, property_id FROM complaints WHERE id = ?').get(complaintId) as any;
  if (!complaint) {
    res.status(404).json({ error: 'Complaint not found' });
    return;
  }
  if (!verifyPropertyAccess(req, complaint.property_id, { write: true })) {
    res.status(403).json({ error: 'Access denied or property is archived' });
    return;
  }

  const { status, resolutionNote } = req.body;
  if (!['pending', 'in_progress', 'resolved'].includes(status)) {
    res.status(400).json({ error: 'Invalid status' });
    return;
  }

  db.prepare(`
    UPDATE complaints
    SET status = ?, resolution_note = ?, updated_at = ?
    WHERE id = ?
  `).run(status, resolutionNote || '', new Date().toISOString(), complaintId);

  res.json({ message: 'Complaint status updated' });
});

// -------------------------------------------------------------
// Notices Endpoints
// -------------------------------------------------------------
app.get('/api/properties/:propertyId/notices', authenticateToken, (req: AuthRequest, res: Response) => {
  const propertyId = Number(req.params.propertyId);
  if (!verifyPropertyAccess(req, propertyId)) {
    res.status(403).json({ error: 'Access denied' });
    return;
  }

  const notices = db.prepare('SELECT * FROM notices WHERE property_id = ? ORDER BY created_at DESC').all(propertyId);
  res.json(notices);
});

app.post('/api/properties/:propertyId/notices', authenticateToken, requireRole('superadmin', 'admin'), (req: AuthRequest, res: Response) => {
  const propertyId = Number(req.params.propertyId);
  if (!verifyPropertyAccess(req, propertyId, { write: true })) {
    res.status(403).json({ error: 'Access denied or property is archived' });
    return;
  }

  const { title, message, priority } = req.body;
  if (!title || !message) {
    res.status(400).json({ error: 'Title and message are required' });
    return;
  }

  const stmt = db.prepare(`
    INSERT INTO notices (property_id, title, message, priority, created_at)
    VALUES (?, ?, ?, ?, ?)
  `);
  const result = stmt.run(propertyId, title.trim(), message.trim(), priority || 'normal', new Date().toISOString());

  logAudit(req.user!.id, 'CREATE_NOTICE', `Notice: ${title}`, req.ip);
  res.status(201).json({ id: Number(result.lastInsertRowid), message: 'Notice posted' });
});

app.delete('/api/notices/:id', authenticateToken, requireRole('superadmin', 'admin'), (req: AuthRequest, res: Response) => {
  const noticeId = Number(req.params.id);
  const notice = db.prepare('SELECT id, property_id, title FROM notices WHERE id = ?').get(noticeId) as any;
  if (!notice) {
    res.status(404).json({ error: 'Notice not found' });
    return;
  }

  if (!verifyPropertyAccess(req, notice.property_id, { write: true })) {
    res.status(403).json({ error: 'Access denied or property is archived' });
    return;
  }

  db.prepare('DELETE FROM notices WHERE id = ?').run(noticeId);
  logAudit(req.user!.id, 'DELETE_NOTICE', `Deleted notice: ${notice.title}`, req.ip);
  res.json({ message: 'Notice deleted' });
});

// -------------------------------------------------------------
// Tenant Portal Specific Endpoints (Self Service)
// -------------------------------------------------------------
app.get('/api/tenant/me', authenticateToken, (req: AuthRequest, res: Response) => {
  if (req.user!.role !== 'tenant') {
    res.status(403).json({ error: 'Tenant portal is for registered tenants' });
    return;
  }

  const tenant = db.prepare(`
    SELECT t.*, r.room_number, r.floor, r.capacity, r.room_type, b.bed_number,
           pr.name as property_name, pr.address as property_address, pr.city as property_city,
           pr.phone as property_phone, pr.email as property_email, pr.upi_id as property_upi_id,
           pr.bank_account_name as property_bank_account_name,
           pr.bank_account_number as property_bank_account_number,
           pr.bank_ifsc as property_bank_ifsc
    FROM tenants t
    JOIN rooms r ON t.room_id = r.id
    JOIN beds b ON t.bed_id = b.id
    JOIN properties pr ON t.property_id = pr.id
    WHERE t.user_id = ?
  `).get(req.user!.id) as any;

  if (!tenant) {
    res.status(404).json({ error: 'Tenant record not found' });
    return;
  }

  const currentPeriod = new Date().toISOString().slice(0, 7);
  const paidRow = db.prepare(`
    SELECT COALESCE(SUM(amount), 0) as paid
    FROM payments
    WHERE tenant_id = ? AND period = ?
  `).get(tenant.id, currentPeriod) as any;

  const currentMonthPaid = paidRow?.paid || 0;
  const currentMonthDue = Math.max(0, tenant.rent - currentMonthPaid);

  res.json({
    ...tenant,
    currentPeriod,
    currentMonthPaid,
    currentMonthDue,
  });
});

app.get('/api/tenant/roommates', authenticateToken, (req: AuthRequest, res: Response) => {
  if (req.user!.role !== 'tenant') {
    res.status(403).json({ error: 'Only tenants can view roommates' });
    return;
  }

  const myStay = db.prepare('SELECT id, room_id, property_id FROM tenants WHERE user_id = ?').get(req.user!.id) as any;
  if (!myStay) {
    res.status(404).json({ error: 'Stay not found' });
    return;
  }

  // Roommates in the SAME room only
  const roommates = db.prepare(`
    SELECT t.id, t.name, t.phone, b.bed_number
    FROM tenants t
    JOIN beds b ON t.bed_id = b.id
    WHERE t.room_id = ? AND t.status = 'active' AND t.id != ?
    ORDER BY b.bed_number ASC
  `).all(myStay.room_id, myStay.id) as any[];

  // Roommate details
  const sanitized = roommates.map((r) => ({
    id: r.id,
    name: r.name,
    bedNumber: r.bed_number,
    phone: r.phone || '9876543210',
  }));

  res.json(sanitized);
});

app.get('/api/tenant/payments', authenticateToken, (req: AuthRequest, res: Response) => {
  if (req.user!.role !== 'tenant') {
    res.status(403).json({ error: 'Tenant access only' });
    return;
  }

  const myStay = db.prepare('SELECT id FROM tenants WHERE user_id = ?').get(req.user!.id) as any;
  if (!myStay) {
    res.status(404).json({ error: 'Stay not found' });
    return;
  }

  const payments = db.prepare(`
    SELECT p.*, r.room_number, b.bed_number, pr.name as property_name
    FROM payments p
    JOIN tenants t ON p.tenant_id = t.id
    JOIN rooms r ON t.room_id = r.id
    JOIN beds b ON t.bed_id = b.id
    JOIN properties pr ON p.property_id = pr.id
    WHERE p.tenant_id = ?
    ORDER BY p.date DESC, p.id DESC
  `).all(myStay.id);

  res.json(payments);
});

app.post('/api/tenant/complaints', authenticateToken, (req: AuthRequest, res: Response) => {
  if (req.user!.role !== 'tenant') {
    res.status(403).json({ error: 'Tenant access only' });
    return;
  }

  const myStay = db.prepare('SELECT id, property_id FROM tenants WHERE user_id = ?').get(req.user!.id) as any;
  if (!myStay) {
    res.status(404).json({ error: 'Stay not found' });
    return;
  }

  const { title, description, category, priority } = req.body;
  if (!title || !description) {
    res.status(400).json({ error: 'Title and description are required' });
    return;
  }

  const stmt = db.prepare(`
    INSERT INTO complaints (property_id, tenant_id, title, description, category, priority, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)
  `);
  const result = stmt.run(
    myStay.property_id,
    myStay.id,
    title.trim(),
    description.trim(),
    category || 'General',
    priority || 'medium',
    new Date().toISOString()
  );

  res.status(201).json({ id: Number(result.lastInsertRowid), message: 'Complaint submitted' });
});

app.get('/api/tenant/complaints', authenticateToken, (req: AuthRequest, res: Response) => {
  if (req.user!.role !== 'tenant') {
    res.status(403).json({ error: 'Tenant access only' });
    return;
  }

  const myStay = db.prepare('SELECT id, property_id FROM tenants WHERE user_id = ?').get(req.user!.id) as any;
  if (!myStay) {
    res.status(404).json({ error: 'Stay not found' });
    return;
  }

  const complaints = db.prepare(`
    SELECT * FROM complaints
    WHERE tenant_id = ?
    ORDER BY created_at DESC
  `).all(myStay.id);

  res.json(complaints);
});

app.post('/api/tenant/requests', authenticateToken, (req: AuthRequest, res: Response) => {
  if (req.user!.role !== 'tenant') {
    res.status(403).json({ error: 'Tenant access only' });
    return;
  }

  const myStay = db.prepare('SELECT id, property_id FROM tenants WHERE user_id = ?').get(req.user!.id) as any;
  if (!myStay) {
    res.status(404).json({ error: 'Stay not found' });
    return;
  }

  const { title, description, request_type, target_date } = req.body;
  if (!title || !description || !request_type) {
    res.status(400).json({ error: 'Request type, title, and description are required' });
    return;
  }

  const now = new Date().toISOString();
  const stmt = db.prepare(`
    INSERT INTO stay_requests (property_id, tenant_id, request_type, title, description, target_date, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)
  `);
  const result = stmt.run(
    myStay.property_id,
    myStay.id,
    request_type,
    title.trim(),
    description.trim(),
    target_date || null,
    now
  );

  res.status(201).json({ id: Number(result.lastInsertRowid), message: 'Request submitted successfully' });
});

app.get('/api/tenant/requests', authenticateToken, (req: AuthRequest, res: Response) => {
  if (req.user!.role !== 'tenant') {
    res.status(403).json({ error: 'Tenant access only' });
    return;
  }

  const myStay = db.prepare('SELECT id, property_id FROM tenants WHERE user_id = ?').get(req.user!.id) as any;
  if (!myStay) {
    res.status(404).json({ error: 'Stay not found' });
    return;
  }

  const requests = db.prepare(`
    SELECT * FROM stay_requests
    WHERE tenant_id = ?
    ORDER BY created_at DESC, id DESC
  `).all(myStay.id);

  res.json(requests);
});

// -------------------------------------------------------------
// Super Admin: Admin Governance & Signup Approval Queue
// -------------------------------------------------------------
app.get('/api/superadmin/admins', authenticateToken, requireRole('superadmin'), (_req: AuthRequest, res: Response) => {
  const admins = db
    .prepare(
      `SELECT u.id, u.name, u.email, u.phone, u.is_active, u.permissions, u.created_at,
              p.id as assigned_property_id, p.name as assigned_property_name, p.status as assigned_property_status
       FROM users u
       LEFT JOIN properties p ON p.admin_id = u.id
       WHERE u.role = 'admin'
       ORDER BY u.id ASC`
    )
    .all() as any[];

  res.json(
    admins.map((a) => ({
      id: a.id,
      name: a.name,
      email: a.email,
      phone: a.phone,
      is_active: a.is_active !== 0,
      permissions: parseAdminPermissions(a.permissions),
      assigned_property_id: a.assigned_property_id ?? null,
      assigned_property_name: a.assigned_property_name ?? null,
      assigned_property_status: a.assigned_property_status ?? null,
      created_at: a.created_at,
    }))
  );
});

app.post('/api/superadmin/admins', authenticateToken, requireRole('superadmin'), (req: AuthRequest, res: Response) => {
  const { name, email, phone, password, propertyId, permissions } = req.body;
  if (!name || !email || !password) {
    res.status(400).json({ error: 'Admin name, email, and password are required' });
    return;
  }

  const normalizedEmail = String(email).trim().toLowerCase();
  if (db.prepare('SELECT id FROM users WHERE LOWER(email) = ?').get(normalizedEmail)) {
    res.status(409).json({ error: 'An account with this email already exists' });
    return;
  }

  const parsedPropertyId = propertyId ? Number(propertyId) : null;
  if (parsedPropertyId !== null) {
    const prop = db.prepare('SELECT id FROM properties WHERE id = ?').get(parsedPropertyId);
    if (!prop) {
      res.status(404).json({ error: 'Selected property not found' });
      return;
    }
  }

  const permObj: AdminPermissions = {
    canEditRentDeposit: permissions?.canEditRentDeposit !== false,
    canDeleteRecords: permissions?.canDeleteRecords !== false,
    canExportBackup: permissions?.canExportBackup !== false,
  };

  const result = db
    .prepare(
      `INSERT INTO users (name, email, password_hash, role, phone, is_active, token_version, permissions, created_at)
       VALUES (?, ?, ?, 'admin', ?, 1, 1, ?, ?)`
    )
    .run(
      String(name).trim(),
      normalizedEmail,
      hashPassword(String(password)),
      phone ? String(phone).trim() : '',
      JSON.stringify(permObj),
      new Date().toISOString()
    );

  const newAdminId = Number(result.lastInsertRowid);
  if (parsedPropertyId !== null) {
    assignPropertyToAdminOneToOne(parsedPropertyId, newAdminId);
  }

  logAudit(req.user!.id, 'APPOINT_ADMIN', `Appointed admin ${normalizedEmail}`, req.ip);
  res.status(201).json({ id: newAdminId, message: 'Admin appointed successfully' });
});

app.put('/api/superadmin/admins/:id', authenticateToken, requireRole('superadmin'), (req: AuthRequest, res: Response) => {
  const adminId = Number(req.params.id);
  const existing = db.prepare("SELECT id, name, phone, permissions FROM users WHERE id = ? AND role = 'admin'").get(adminId) as any;
  if (!existing) {
    res.status(404).json({ error: 'Admin account not found' });
    return;
  }

  const { name, phone, propertyId, permissions } = req.body;
  const currentPerm = parseAdminPermissions(existing.permissions);
  const nextPerm: AdminPermissions = permissions
    ? {
        canEditRentDeposit: permissions.canEditRentDeposit !== undefined ? Boolean(permissions.canEditRentDeposit) : currentPerm.canEditRentDeposit,
        canDeleteRecords: permissions.canDeleteRecords !== undefined ? Boolean(permissions.canDeleteRecords) : currentPerm.canDeleteRecords,
        canExportBackup: permissions.canExportBackup !== undefined ? Boolean(permissions.canExportBackup) : currentPerm.canExportBackup,
      }
    : currentPerm;

  db.prepare('UPDATE users SET name = ?, phone = ?, permissions = ? WHERE id = ?').run(
    name !== undefined ? String(name).trim() : existing.name,
    phone !== undefined ? String(phone).trim() : existing.phone,
    JSON.stringify(nextPerm),
    adminId
  );

  if (Object.prototype.hasOwnProperty.call(req.body, 'propertyId')) {
    const parsedPropertyId = propertyId ? Number(propertyId) : null;
    if (parsedPropertyId !== null) {
      const prop = db.prepare('SELECT id FROM properties WHERE id = ?').get(parsedPropertyId);
      if (!prop) {
        res.status(404).json({ error: 'Selected property not found' });
        return;
      }
    }
    assignPropertyToAdminOneToOne(parsedPropertyId, adminId);
  }

  logAudit(req.user!.id, 'UPDATE_ADMIN', `Updated admin ID ${adminId} assignment & permissions`, req.ip);
  res.json({ message: 'Admin assignment and permissions updated' });
});

app.post('/api/superadmin/admins/:id/status', authenticateToken, requireRole('superadmin'), (req: AuthRequest, res: Response) => {
  const adminId = Number(req.params.id);
  const existing = db.prepare("SELECT id, email FROM users WHERE id = ? AND role = 'admin'").get(adminId) as any;
  if (!existing) {
    res.status(404).json({ error: 'Admin account not found' });
    return;
  }

  const isActive = Boolean(req.body.isActive);
  db.prepare('UPDATE users SET is_active = ?, token_version = token_version + 1 WHERE id = ?').run(isActive ? 1 : 0, adminId);
  if (!isActive) {
    // Suspending removes the admin from their assigned property position cleanly without affecting property/tenant data
    db.prepare('UPDATE properties SET admin_id = NULL WHERE admin_id = ?').run(adminId);
  }
  logAudit(req.user!.id, isActive ? 'ACTIVATE_ADMIN' : 'SUSPEND_ADMIN', `Admin ${existing.email}`, req.ip);
  res.json({
    message: isActive
      ? 'Admin account activated'
      : 'Admin suspended and removed from their Property Admin position',
  });
});

app.post('/api/superadmin/admins/:id/reset-access', authenticateToken, requireRole('superadmin'), (req: AuthRequest, res: Response) => {
  const adminId = Number(req.params.id);
  const existing = db.prepare("SELECT id, email FROM users WHERE id = ? AND role = 'admin'").get(adminId) as any;
  if (!existing) {
    res.status(404).json({ error: 'Admin account not found' });
    return;
  }

  const newPassword = req.body?.password ? String(req.body.password).trim() : '';
  if (newPassword) {
    db.prepare('UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?').run(
      hashPassword(newPassword),
      adminId
    );
  } else {
    db.prepare('UPDATE users SET token_version = token_version + 1 WHERE id = ?').run(adminId);
  }

  logAudit(req.user!.id, 'RESET_ADMIN_ACCESS', `Reset access for ${existing.email}`, req.ip);
  res.json({
    message: newPassword
      ? 'Admin password updated and active sessions revoked without affecting tenant data.'
      : 'Admin sessions revoked cleanly without affecting tenant data.',
  });
});

app.delete('/api/superadmin/admins/:id', authenticateToken, requireRole('superadmin'), (req: AuthRequest, res: Response) => {
  const adminId = Number(req.params.id);
  const existing = db.prepare("SELECT id, email FROM users WHERE id = ? AND role = 'admin'").get(adminId) as any;
  if (!existing) {
    res.status(404).json({ error: 'Admin account not found' });
    return;
  }

  // Properties keep existing rooms, tenants, and payments (admin_id sets to NULL)
  db.prepare('UPDATE properties SET admin_id = NULL WHERE admin_id = ?').run(adminId);
  db.prepare('DELETE FROM users WHERE id = ?').run(adminId);
  logAudit(req.user!.id, 'REMOVE_ADMIN', `Removed admin ${existing.email}`, req.ip);
  res.json({ message: 'Admin removed cleanly; all properties and tenant data remain intact.' });
});

app.get('/api/superadmin/admin-requests', authenticateToken, requireRole('superadmin'), (_req: AuthRequest, res: Response) => {
  const requests = db
    .prepare(
      `SELECT r.id, r.name, r.email, r.phone, r.requested_property_id, r.status, r.reviewer_note,
              r.assigned_property_id, r.created_at, r.reviewed_at,
              p.name as assigned_property_name
       FROM admin_signup_requests r
       LEFT JOIN properties p ON r.assigned_property_id = p.id
       ORDER BY CASE WHEN r.status = 'pending' THEN 0 ELSE 1 END, r.created_at DESC, r.id DESC`
    )
    .all();
  res.json(requests);
});

app.post('/api/superadmin/admin-requests/:id/approve', authenticateToken, requireRole('superadmin'), (req: AuthRequest, res: Response) => {
  const reqId = Number(req.params.id);
  const signupReq = db.prepare('SELECT * FROM admin_signup_requests WHERE id = ?').get(reqId) as any;
  if (!signupReq) {
    res.status(404).json({ error: 'Admin signup request not found' });
    return;
  }
  if (signupReq.status !== 'pending') {
    res.status(400).json({ error: 'This signup request has already been processed' });
    return;
  }

  if (db.prepare('SELECT id FROM users WHERE LOWER(email) = LOWER(?)').get(signupReq.email)) {
    res.status(409).json({ error: 'An active user already exists for this email' });
    return;
  }

  const parsedPropertyId = req.body?.propertyId ? Number(req.body.propertyId) : null;
  if (parsedPropertyId !== null) {
    const prop = db.prepare('SELECT id FROM properties WHERE id = ?').get(parsedPropertyId);
    if (!prop) {
      res.status(404).json({ error: 'Selected property not found' });
      return;
    }
  }

  const permObj: AdminPermissions = {
    canEditRentDeposit: req.body?.permissions?.canEditRentDeposit !== false,
    canDeleteRecords: req.body?.permissions?.canDeleteRecords !== false,
    canExportBackup: req.body?.permissions?.canExportBackup !== false,
  };

  const now = new Date().toISOString();
  const userRes = db
    .prepare(
      `INSERT INTO users (name, email, password_hash, role, phone, is_active, token_version, permissions, created_at)
       VALUES (?, ?, ?, 'admin', ?, 1, 1, ?, ?)`
    )
    .run(signupReq.name, signupReq.email, signupReq.password_hash, signupReq.phone, JSON.stringify(permObj), now);

  const newAdminId = Number(userRes.lastInsertRowid);
  if (parsedPropertyId !== null) {
    assignPropertyToAdminOneToOne(parsedPropertyId, newAdminId);
  }

  db.prepare(
    `UPDATE admin_signup_requests
     SET status = 'approved', assigned_property_id = ?, reviewed_at = ?
     WHERE id = ?`
  ).run(parsedPropertyId, now, reqId);

  logAudit(req.user!.id, 'APPROVE_ADMIN_REQUEST', `Approved ${signupReq.email}`, req.ip);
  res.json({ id: newAdminId, message: `${signupReq.name} approved as Admin` });
});

app.post('/api/superadmin/admin-requests/:id/reject', authenticateToken, requireRole('superadmin'), (req: AuthRequest, res: Response) => {
  const reqId = Number(req.params.id);
  const signupReq = db.prepare('SELECT * FROM admin_signup_requests WHERE id = ?').get(reqId) as any;
  if (!signupReq) {
    res.status(404).json({ error: 'Admin signup request not found' });
    return;
  }
  if (signupReq.status !== 'pending') {
    res.status(400).json({ error: 'This signup request has already been processed' });
    return;
  }

  db.prepare(
    `UPDATE admin_signup_requests
     SET status = 'rejected', reviewer_note = ?, reviewed_at = ?
     WHERE id = ?`
  ).run(req.body?.note ? String(req.body.note).trim() : null, new Date().toISOString(), reqId);

  logAudit(req.user!.id, 'REJECT_ADMIN_REQUEST', `Rejected ${signupReq.email}`, req.ip);
  res.json({ message: 'Admin signup request rejected' });
});

// -------------------------------------------------------------
// Backup Export Endpoint (Excel .xlsx)
// -------------------------------------------------------------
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

app.get('/api/backup/export', authenticateToken, requireRole('superadmin', 'admin'), async (req: AuthRequest, res: Response) => {
  const rawPropertyId = req.query.propertyId;
  const propertyId = rawPropertyId ? Number(rawPropertyId) : undefined;

  if (propertyId !== undefined) {
    if (!Number.isFinite(propertyId) || propertyId <= 0 || !verifyPropertyAccess(req, propertyId)) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }
  }

  let scopedPropertyIds: number[] = [];
  if (propertyId !== undefined) {
    scopedPropertyIds = [propertyId];
  } else if (req.user!.role === 'admin') {
    const adminProps = db.prepare('SELECT id FROM properties WHERE admin_id = ?').all(req.user!.id) as { id: number }[];
    scopedPropertyIds = adminProps.map((p) => p.id);
  }

  const filterClause =
    propertyId !== undefined || req.user!.role === 'admin'
      ? scopedPropertyIds.length > 0
        ? `IN (${scopedPropertyIds.map(() => '?').join(',')})`
        : 'IN (-1)'
      : null;
  const filterParams = filterClause && scopedPropertyIds.length > 0 ? scopedPropertyIds : [];

  const properties = (
    filterClause
      ? db.prepare(`SELECT * FROM properties WHERE id ${filterClause} ORDER BY id ASC`).all(...filterParams)
      : db.prepare('SELECT * FROM properties ORDER BY id ASC').all()
  ) as any[];

  const rooms = (
    filterClause
      ? db
          .prepare(
            `SELECT r.*, pr.name as property_name
             FROM rooms r
             JOIN properties pr ON r.property_id = pr.id
             WHERE r.property_id ${filterClause}
             ORDER BY r.property_id ASC, r.room_number ASC`
          )
          .all(...filterParams)
      : db
          .prepare(
            `SELECT r.*, pr.name as property_name
             FROM rooms r
             JOIN properties pr ON r.property_id = pr.id
             ORDER BY r.property_id ASC, r.room_number ASC`
          )
          .all()
  ) as any[];

  const beds = (
    filterClause
      ? db
          .prepare(
            `SELECT b.*, r.room_number, pr.name as property_name
             FROM beds b
             JOIN rooms r ON b.room_id = r.id
             JOIN properties pr ON r.property_id = pr.id
             WHERE r.property_id ${filterClause}
             ORDER BY r.property_id ASC, r.room_number ASC, b.bed_number ASC`
          )
          .all(...filterParams)
      : db
          .prepare(
            `SELECT b.*, r.room_number, pr.name as property_name
             FROM beds b
             JOIN rooms r ON b.room_id = r.id
             JOIN properties pr ON r.property_id = pr.id
             ORDER BY r.property_id ASC, r.room_number ASC, b.bed_number ASC`
          )
          .all()
  ) as any[];

  const tenants = (
    filterClause
      ? db
          .prepare(
            `SELECT t.*, r.room_number, b.bed_number, pr.name as property_name
             FROM tenants t
             JOIN rooms r ON t.room_id = r.id
             JOIN beds b ON t.bed_id = b.id
             JOIN properties pr ON t.property_id = pr.id
             WHERE t.property_id ${filterClause}
             ORDER BY t.property_id ASC, t.status ASC, t.name ASC`
          )
          .all(...filterParams)
      : db
          .prepare(
            `SELECT t.*, r.room_number, b.bed_number, pr.name as property_name
             FROM tenants t
             JOIN rooms r ON t.room_id = r.id
             JOIN beds b ON t.bed_id = b.id
             JOIN properties pr ON t.property_id = pr.id
             ORDER BY t.property_id ASC, t.status ASC, t.name ASC`
          )
          .all()
  ) as any[];

  const payments = (
    filterClause
      ? db
          .prepare(
            `SELECT p.*, t.name as tenant_name, pr.name as property_name
             FROM payments p
             JOIN tenants t ON p.tenant_id = t.id
             JOIN properties pr ON p.property_id = pr.id
             WHERE p.property_id ${filterClause}
             ORDER BY p.date DESC, p.id DESC`
          )
          .all(...filterParams)
      : db
          .prepare(
            `SELECT p.*, t.name as tenant_name, pr.name as property_name
             FROM payments p
             JOIN tenants t ON p.tenant_id = t.id
             JOIN properties pr ON p.property_id = pr.id
             ORDER BY p.date DESC, p.id DESC`
          )
          .all()
  ) as any[];

  const expenses = (
    filterClause
      ? db
          .prepare(
            `SELECT e.*, pr.name as property_name
             FROM expenses e
             JOIN properties pr ON e.property_id = pr.id
             WHERE e.property_id ${filterClause}
             ORDER BY e.date DESC, e.id DESC`
          )
          .all(...filterParams)
      : db
          .prepare(
            `SELECT e.*, pr.name as property_name
             FROM expenses e
             JOIN properties pr ON e.property_id = pr.id
             ORDER BY e.date DESC, e.id DESC`
          )
          .all()
  ) as any[];

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'StayDesk';
  workbook.created = new Date();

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
  const fileName = `staydesk-backup-${fileTag}-${new Date().toISOString().slice(0, 10)}.xlsx`;

  logAudit(req.user!.id, 'EXPORT_BACKUP', `Excel export (${propertyId ? `Property ID: ${propertyId}` : 'ALL'})`, req.ip);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
  const buffer = await workbook.xlsx.writeBuffer();
  res.send(Buffer.from(buffer));
});

// -------------------------------------------------------------
// Serve Production Static Web Files (from dist/)
// -------------------------------------------------------------
const distDir = path.resolve(process.cwd(), 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (req: Request, res: Response) => {
    if (!req.path.startsWith('/api/')) {
      res.sendFile(path.join(distDir, 'index.html'));
    } else {
      res.status(404).json({ error: 'API endpoint not found' });
    }
  });
}

app.listen(Number(PORT), '0.0.0.0', () => {
  console.log(`StayDesk Production API Server running on port ${PORT}`);
});
