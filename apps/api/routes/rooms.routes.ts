import type { Response, Router } from 'express';
import { db, logAudit } from '../db.ts';
import {
  authenticateToken,
  requireAdminPermission,
  requireRole,
  verifyPropertyAccess,
  type AuthRequest,
} from '../auth.ts';
import { getPropertyBedAvailability, getPropertyRooms, getRoomScope } from '../queries.ts';
import { createRoomRecord, deleteRoomRecord, RoomWriteError } from '../rooms.ts';
import { availabilityQuerySchema, roomCreateSchema } from '../http/schemas.ts';
import { auditSupportAccess, requireExistingPropertyWrite, staffOnly } from '../http/middleware.ts';

export function registerRoomRoutes(api: Router): void {
  api.get('/properties/:propertyId/rooms', authenticateToken, staffOnly, (req: AuthRequest, res: Response) => {
    const propertyId = Number(req.params.propertyId);
    if (!verifyPropertyAccess(req, propertyId)) {
      res.status(403).json({ error: 'Access denied to this property' });
      return;
    }

    auditSupportAccess(req, 'SUPPORT_VIEW_ROOMS', `Property ID ${propertyId}`);
    res.json(getPropertyRooms(db, propertyId));
  });

  api.get('/properties/:propertyId/beds/availability', authenticateToken, staffOnly, (req: AuthRequest, res: Response) => {
    const propertyId = Number(req.params.propertyId);
    if (!verifyPropertyAccess(req, propertyId)) {
      res.status(403).json({ error: 'Access denied to this property' });
      return;
    }

    const parsedQuery = availabilityQuerySchema.safeParse(req.query);
    if (!parsedQuery.success) {
      res.status(400).json({ error: 'Valid startDate and endDate values are required, with endDate on or after startDate' });
      return;
    }

    const { startDate, endDate } = parsedQuery.data;
    res.json(getPropertyBedAvailability(db, propertyId, startDate, endDate));
  });

  api.post('/properties/:propertyId/rooms', authenticateToken, requireRole('superadmin', 'admin'), requireExistingPropertyWrite, (req: AuthRequest, res: Response) => {
    const propertyId = Number(req.params.propertyId);
    const parsedBody = roomCreateSchema.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({ error: 'Room number, valid capacity, floor and rent details are required' });
      return;
    }

    try {
      const room = parsedBody.data;
      const roomId = createRoomRecord(db, { ...room, propertyId });
      logAudit(req.user!.id, 'CREATE_ROOM', `Room ${room.roomNumber} (capacity: ${room.capacity})`, req.ip);
      res.status(201).json({ id: roomId, message: 'Room created successfully with beds' });
    } catch (error) {
      if (error instanceof RoomWriteError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
      }
      throw error;
    }
  });

  api.delete('/rooms/:id', authenticateToken, requireRole('superadmin', 'admin'), requireAdminPermission('canDeleteRecords', 'delete records'), (req: AuthRequest, res: Response) => {
    const roomId = Number(req.params.id);
    const room = getRoomScope(db, roomId);
    if (!room) {
      res.status(404).json({ error: 'Room not found' });
      return;
    }

    if (!verifyPropertyAccess(req, room.property_id, { write: true })) {
      res.status(403).json({ error: 'Access denied or property is archived' });
      return;
    }

    try {
      const deletedRoom = deleteRoomRecord(db, roomId);
      if (!deletedRoom) {
        res.status(404).json({ error: 'Room not found' });
        return;
      }

      logAudit(req.user!.id, 'DELETE_ROOM', `Room ${deletedRoom.roomNumber}`, req.ip);
      res.json({ message: 'Room deleted successfully' });
    } catch (error) {
      if (error instanceof RoomWriteError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
      }
      throw error;
    }
  });
}
