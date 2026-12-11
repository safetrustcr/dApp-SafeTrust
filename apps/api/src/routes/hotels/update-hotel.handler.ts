import type { Response } from 'express';
import { validateHotelInput, type HotelInput } from '@safetrust/types';
import type { AuthenticatedRequest } from '../../middleware/auth.middleware.js';
import {
  findHotelUserByFirebaseUid,
  getHotelById,
  hasUnsettledReservations,
  isHotelManager,
  isPlatformAdmin,
  toGeoJSONPoint,
  updateHotel,
  type UpdateHotelDbInput,
} from '../../services/hotels-db.js';

export async function updateHotelHandler(
  req: AuthenticatedRequest,
  res: Response,
): Promise<Response> {
  try {
    const { id } = req.params;
    if (!id) {
      return res.status(400).json({ error: 'Hotel ID is required' });
    }

    const { uid } = req.user;

    // Check hotel exists
    const hotel = await getHotelById(id);
    if (!hotel) {
      return res.status(404).json({ error: 'Hotel not found' });
    }

    // Check platform admin status
    const isAdmin = (req.user.role === 'admin') || (await isPlatformAdmin(uid));

    // Resolve user in hotel_industry
    const hotelUser = await findHotelUserByFirebaseUid(uid);

    // Only platform admins or the owning MANAGER may update
    if (!isAdmin) {
      const isManager = hotelUser?.role?.toUpperCase() === 'MANAGER';
      if (!isManager) {
        return res.status(403).json({
          error: 'Forbidden',
          message: 'Only managers and platform admins can update hotels',
        });
      }

      if (hotel.owner_user_id !== hotelUser?.id) {
        return res.status(403).json({
          error: 'Forbidden',
          message: 'You do not have permission to manage this hotel',
        });
      }
    }

    // Validate update input using the shared validator
    const body: HotelInput = req.body || {};
    const validation = validateHotelInput(body, { isUpdate: true });
    if (!validation.valid) {
      return res.status(400).json({
        error: validation.message,
        errors: validation.errors,
      });
    }

    // Only an admin can move a hotel to another manager: it changes who gets paid.
    const ownerUserId = typeof body.ownerUserId === 'string' ? body.ownerUserId.trim() : '';
    const changesOwner = ownerUserId !== '' && ownerUserId !== hotel.owner_user_id;
    if (changesOwner) {
      if (!isAdmin) {
        return res.status(403).json({ error: 'Forbidden', message: 'Only platform admins can change the hotel owner' });
      }
      if (!(await isHotelManager(ownerUserId))) {
        return res.status(400).json({ error: 'Choose a registered hotel manager.', errors: { ownerUserId: 'Choose a registered hotel manager.' } });
      }
      if (await hasUnsettledReservations(id)) {
        return res.status(409).json({ code: 'HOTEL_HAS_UNSETTLED_RESERVATIONS', error: 'This hotel has bookings in progress. Change the owner after they are settled.' });
      }
    }

    // Prepare update payload with allowed fields only (updated_at is maintained by trigger)
    const updatePayload: UpdateHotelDbInput = {};
    if (body.image_urls !== undefined) updatePayload.image_urls = body.image_urls;
    if (changesOwner) updatePayload.owner_user_id = ownerUserId;
    if (body.name !== undefined) {
      updatePayload.name = body.name.trim();
    }
    if (body.address !== undefined) {
      updatePayload.address = body.address.trim();
    }
    if (body.description !== undefined) {
      updatePayload.description = body.description ? body.description.trim() : null;
    }
    if (body.locationArea !== undefined || body.location_area !== undefined) {
      const loc = body.locationArea ?? body.location_area;
      updatePayload.location_area = loc ? loc.trim() : null;
    }
    if (
      body.latitude !== undefined ||
      body.longitude !== undefined ||
      body.lat !== undefined ||
      body.lng !== undefined
    ) {
      const rawLat = body.latitude !== undefined ? body.latitude : body.lat;
      const rawLng = body.longitude !== undefined ? body.longitude : body.lng;
      updatePayload.coordinates = toGeoJSONPoint(rawLat, rawLng);
    }

    const updated = await updateHotel(id, updatePayload);

    return res.status(200).json({
      hotel: {
        ...updated,
        latitude: updated.coordinates?.coordinates ? updated.coordinates.coordinates[1] : null,
        longitude: updated.coordinates?.coordinates ? updated.coordinates.coordinates[0] : null,
      },
    });
  } catch (error) {
    console.error('[hotels/update] Failed to update hotel:', error);
    return res.status(500).json({
      error: 'Internal server error updating hotel',
      detail: error instanceof Error ? error.message : String(error),
    });
  }
}
