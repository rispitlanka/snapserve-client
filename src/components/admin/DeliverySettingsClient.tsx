'use client';

import AppLoader from '@/components/common/AppLoader';
import {
  statusToggleButtonClass,
  statusToggleButtonKnobClass,
} from '@/components/common/StatusToggleControl';
import Input from '@/components/form/input/InputField';
import Label from '@/components/form/Label';
import Button from '@/components/ui/button/Button';
import { Modal } from '@/components/ui/modal';
import {
  createDeliveryZone,
  deleteDeliveryZone,
  getDeliverySettings,
  updateDeliverySettings,
  updateDeliveryZone,
  type DeliveryPoint,
  type DeliveryZone,
} from '@/lib/delivery';
import { getAuthSession, ROLE_DASHBOARD_ROUTE } from '@/lib/auth';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { ZONE_COLORS } from './DeliveryZoneMap';

const DeliveryZoneMap = dynamic(() => import('./DeliveryZoneMap'), {
  ssr: false,
  loading: () => (
    <div className="flex h-[28rem] items-center justify-center text-sm text-gray-500 dark:text-gray-400">
      Loading map...
    </div>
  ),
});

const DECIMAL_INPUT_RE = /^\d*\.?\d{0,2}$/;
const COORD_INPUT_RE = /^-?\d*\.?\d{0,6}$/;

type ClickMode = 'none' | 'pin' | 'draw';

const isNear = (a: DeliveryPoint, b: DeliveryPoint) =>
  Math.abs(a.lat - b.lat) < 0.00035 && Math.abs(a.lng - b.lng) < 0.00035;

export default function DeliverySettingsClient() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [savingZone, setSavingZone] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [latInput, setLatInput] = useState('');
  const [lngInput, setLngInput] = useState('');
  const [restaurantLat, setRestaurantLat] = useState<number | null>(null);
  const [restaurantLng, setRestaurantLng] = useState<number | null>(null);
  const [zones, setZones] = useState<DeliveryZone[]>([]);
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);
  const [clickMode, setClickMode] = useState<ClickMode>('none');
  const [draftPoints, setDraftPoints] = useState<DeliveryPoint[]>([]);
  const [zoneModalOpen, setZoneModalOpen] = useState(false);
  const [editingZoneId, setEditingZoneId] = useState<string | null>(null);
  const [zoneName, setZoneName] = useState('');
  const [zoneAmount, setZoneAmount] = useState('');
  const [includeGeometry, setIncludeGeometry] = useState(false);

  const selectedZone = useMemo(
    () => zones.find((zone) => zone.id === selectedZoneId) ?? null,
    [selectedZoneId, zones],
  );

  const loadSettings = async (accessToken: string) => {
    const settings = await getDeliverySettings(accessToken);
    setEnabled(settings.deliveryEnabled);
    setRestaurantLat(settings.deliveryLat);
    setRestaurantLng(settings.deliveryLng);
    setLatInput(
      settings.deliveryLat != null ? String(settings.deliveryLat) : '',
    );
    setLngInput(
      settings.deliveryLng != null ? String(settings.deliveryLng) : '',
    );
    setZones(settings.zones);
  };

  useEffect(() => {
    const init = async () => {
      const session = getAuthSession();
      if (!session) {
        router.replace('/signin');
        return;
      }
      if (session.user.role !== 'admin') {
        router.replace(ROLE_DASHBOARD_ROUTE[session.user.role]);
        return;
      }

      setReady(true);
      setLoading(true);
      try {
        await loadSettings(session.accessToken);
      } catch (err) {
        toast.error(
          err instanceof Error
            ? err.message
            : 'Failed to load delivery settings.',
        );
      } finally {
        setLoading(false);
      }
    };

    void init();
  }, [router]);

  const persistSettings = async (payload: {
    deliveryEnabled?: boolean;
    deliveryLat?: number | null;
    deliveryLng?: number | null;
  }) => {
    const session = getAuthSession();
    if (!session) {
      toast.error('Session not found.');
      return false;
    }
    setSavingSettings(true);
    try {
      const updated = await updateDeliverySettings(
        session.accessToken,
        payload,
      );
      setEnabled(updated.deliveryEnabled);
      setRestaurantLat(updated.deliveryLat);
      setRestaurantLng(updated.deliveryLng);
      setLatInput(
        updated.deliveryLat != null ? String(updated.deliveryLat) : '',
      );
      setLngInput(
        updated.deliveryLng != null ? String(updated.deliveryLng) : '',
      );
      return true;
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : 'Failed to update delivery settings.',
      );
      return false;
    } finally {
      setSavingSettings(false);
    }
  };

  const handleToggleEnabled = async () => {
    const next = !enabled;
    if (next && (restaurantLat == null || restaurantLng == null)) {
      toast.error(
        'Set the restaurant location on the map before enabling delivery.',
      );
      setClickMode('pin');
      return;
    }
    await persistSettings({ deliveryEnabled: next });
  };

  const savePin = async (lat: number, lng: number) => {
    const ok = await persistSettings({
      deliveryLat: lat,
      deliveryLng: lng,
    });
    if (ok) {
      setClickMode('none');
      toast.success('Restaurant location saved.');
    }
  };

  const handleSavePinFromInputs = async () => {
    const lat = Number(latInput);
    const lng = Number(lngInput);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      toast.error('Enter valid latitude and longitude.');
      return;
    }
    await savePin(lat, lng);
  };

  const openZoneModal = (points: DeliveryPoint[], zone?: DeliveryZone) => {
    setDraftPoints(points);
    if (zone) {
      setEditingZoneId(zone.id);
      setZoneName(zone.name);
      setZoneAmount(String(zone.deliveryAmount));
    } else if (!editingZoneId) {
      setZoneName('');
      setZoneAmount('');
    }
    setZoneModalOpen(true);
  };

  const closeDraftZone = (points: DeliveryPoint[]) => {
    if (points.length < 3) {
      toast.error(
        'Click at least 3 points, then click the first point to close the zone.',
      );
      return;
    }
    const first = points[0];
    const last = points[points.length - 1];
    const closed = isNear(first, last) ? points : [...points, first];
    const zone = editingZoneId
      ? zones.find((item) => item.id === editingZoneId)
      : undefined;
    setIncludeGeometry(true);
    openZoneModal(closed, zone);
  };

  const handleMapClick = (lat: number, lng: number) => {
    if (clickMode === 'pin') {
      setLatInput(lat.toFixed(6));
      setLngInput(lng.toFixed(6));
      void savePin(lat, lng);
      return;
    }

    if (clickMode !== 'draw') return;

    const nextPoint = { lat, lng };
    if (draftPoints.length >= 3 && isNear(draftPoints[0], nextPoint)) {
      closeDraftZone(draftPoints);
      return;
    }
    setDraftPoints((prev) => [...prev, nextPoint]);
  };

  const handleSaveZone = async (event: React.FormEvent) => {
    event.preventDefault();
    const name = zoneName.trim();
    const amount = Number(zoneAmount);
    if (!name) {
      toast.error('Zone name is required.');
      return;
    }
    if (!Number.isFinite(amount) || amount < 0) {
      toast.error('Enter a valid delivery amount.');
      return;
    }
    if (!editingZoneId || includeGeometry) {
      if (draftPoints.length < 4) {
        toast.error('A zone must close by ending at the starting point.');
        return;
      }
      const first = draftPoints[0];
      const last = draftPoints[draftPoints.length - 1];
      if (!isNear(first, last)) {
        toast.error('Click the first point again to close the zone.');
        return;
      }
    }

    const session = getAuthSession();
    if (!session) {
      toast.error('Session not found.');
      return;
    }

    setSavingZone(true);
    try {
      if (editingZoneId) {
        const updated = await updateDeliveryZone(
          session.accessToken,
          editingZoneId,
          {
            name,
            deliveryAmount: amount,
            ...(includeGeometry ? { points: draftPoints } : {}),
          },
        );
        setZones((prev) =>
          prev.map((zone) => (zone.id === updated.id ? updated : zone)),
        );
        toast.success('Zone updated.');
      } else {
        const created = await createDeliveryZone(session.accessToken, {
          name,
          deliveryAmount: amount,
          points: draftPoints,
        });
        setZones((prev) => [...prev, created]);
        toast.success('Zone created.');
      }
      setZoneModalOpen(false);
      setClickMode('none');
      setDraftPoints([]);
      setEditingZoneId(null);
      setIncludeGeometry(false);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to save delivery zone.',
      );
    } finally {
      setSavingZone(false);
    }
  };

  const handleDeleteZone = async (zone: DeliveryZone) => {
    const session = getAuthSession();
    if (!session) {
      toast.error('Session not found.');
      return;
    }
    try {
      await deleteDeliveryZone(session.accessToken, zone.id);
      setZones((prev) => prev.filter((item) => item.id !== zone.id));
      if (selectedZoneId === zone.id) setSelectedZoneId(null);
      toast.success('Zone deleted.');
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to delete delivery zone.',
      );
    }
  };

  if (!ready) return <AppLoader message="Loading delivery settings..." />;
  if (loading) return <AppLoader message="Loading delivery settings..." />;

  return (
    <div className="space-y-5 rounded-2xl border border-gray-200 bg-white p-5 sm:p-6 dark:border-gray-800 dark:bg-white/3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-gray-800 dark:text-white/90">
            Delivery
          </h1>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
            Set the restaurant pin, then draw delivery zones on the Sri Lanka
            map. Nested zones are allowed — the innermost zone wins.
          </p>
        </div>
        <div className="flex h-[42px] items-center justify-between gap-4 rounded-lg border border-gray-200 px-3 dark:border-gray-700">
          <span className="text-sm font-medium text-gray-800 dark:text-white/90">
            Delivery available
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={enabled}
            disabled={savingSettings}
            onClick={() => void handleToggleEnabled()}
            className={statusToggleButtonClass(enabled)}
          >
            <span className={statusToggleButtonKnobClass(enabled)} />
          </button>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
        <div className="space-y-4">
          <div className="rounded-xl border border-gray-200 p-4 dark:border-gray-700">
            <h2 className="text-sm font-semibold text-gray-800 dark:text-white/90">
              Restaurant location
            </h2>
            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
              Click “Set pin on map”, then tap the restaurant on the map. Or
              type coordinates.
            </p>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <div>
                <Label>Latitude</Label>
                <Input
                  type="text"
                  inputMode="decimal"
                  value={latInput}
                  onChange={(event) => {
                    const next = event.target.value;
                    if (
                      next === '' ||
                      next === '-' ||
                      COORD_INPUT_RE.test(next)
                    )
                      setLatInput(next);
                  }}
                  placeholder="9.661500"
                />
              </div>
              <div>
                <Label>Longitude</Label>
                <Input
                  type="text"
                  inputMode="decimal"
                  value={lngInput}
                  onChange={(event) => {
                    const next = event.target.value;
                    if (
                      next === '' ||
                      next === '-' ||
                      COORD_INPUT_RE.test(next)
                    )
                      setLngInput(next);
                  }}
                  placeholder="80.025500"
                />
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setClickMode('pin')}
              >
                {clickMode === 'pin' ? 'Click the map…' : 'Set pin on map'}
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={savingSettings}
                onClick={() => void handleSavePinFromInputs()}
              >
                Save location
              </Button>
            </div>
          </div>

          <div className="rounded-xl border border-gray-200 p-4 dark:border-gray-700">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-gray-800 dark:text-white/90">
                Zones
              </h2>
              <Button
                type="button"
                size="sm"
                disabled={restaurantLat == null}
                onClick={() => {
                  setSelectedZoneId(null);
                  setEditingZoneId(null);
                  setDraftPoints([]);
                  setClickMode('draw');
                }}
              >
                Draw zone
              </Button>
            </div>
            {clickMode === 'draw' ? (
              <div className="mt-3 space-y-2 rounded-lg bg-gray-50 p-3 text-xs text-gray-600 dark:bg-gray-800 dark:text-gray-300">
                <p>
                  Click as many corners as you need. To close the zone, click
                  the first point again (it turns green after 3 points).
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setDraftPoints((prev) => prev.slice(0, -1))}
                    disabled={draftPoints.length === 0}
                  >
                    Undo
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setClickMode('none');
                      setDraftPoints([]);
                    }}
                  >
                    Cancel
                  </Button>
                </div>
                {draftPoints.length > 0 ? (
                  <p className="text-[11px] text-gray-500 dark:text-gray-400">
                    {draftPoints.length} point
                    {draftPoints.length === 1 ? '' : 's'}
                    {draftPoints.length >= 3
                      ? ' — click the first point to close'
                      : ''}
                  </p>
                ) : null}
              </div>
            ) : null}

            <div className="mt-3 space-y-2">
              {zones.length === 0 ? (
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  No zones yet.
                </p>
              ) : (
                zones.map((zone, index) => {
                  const color = ZONE_COLORS[index % ZONE_COLORS.length];
                  const active = zone.id === selectedZoneId;
                  return (
                    <div
                      key={zone.id}
                      className={`rounded-lg border px-3 py-2 ${
                        active
                          ? 'border-brand-400 bg-brand-50/70 dark:border-brand-500/40 dark:bg-brand-500/10'
                          : 'border-gray-200 dark:border-gray-700'
                      }`}
                    >
                      <button
                        type="button"
                        className="flex w-full items-center gap-2 text-left"
                        onClick={() => setSelectedZoneId(zone.id)}
                      >
                        <span
                          className="h-3 w-3 shrink-0 rounded-full"
                          style={{ backgroundColor: color }}
                        />
                        <span className="min-w-0 flex-1 truncate text-sm font-medium text-gray-800 dark:text-gray-100">
                          {zone.name}
                        </span>
                        <span className="text-xs text-gray-500 dark:text-gray-400">
                          LKR {zone.deliveryAmount.toFixed(2)}
                        </span>
                      </button>
                      {active ? (
                        <div className="mt-2 flex flex-wrap gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setIncludeGeometry(false);
                              openZoneModal(zone.points, zone);
                            }}
                          >
                            Edit
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setDraftPoints([]);
                              setEditingZoneId(zone.id);
                              setZoneName(zone.name);
                              setZoneAmount(String(zone.deliveryAmount));
                              setClickMode('draw');
                            }}
                          >
                            Redraw
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => void handleDeleteZone(zone)}
                          >
                            Delete
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        <div className="h-[32rem] overflow-hidden rounded-xl border border-gray-200 dark:border-gray-700">
          <DeliveryZoneMap
            restaurantLat={restaurantLat}
            restaurantLng={restaurantLng}
            zones={zones}
            selectedZoneId={selectedZoneId}
            draftPoints={draftPoints}
            clickMode={clickMode}
            onMapClick={handleMapClick}
            onSelectZone={setSelectedZoneId}
            onCloseDraft={() => closeDraftZone(draftPoints)}
          />
        </div>
      </div>

      {selectedZone && clickMode === 'none' ? (
        <p className="text-xs text-gray-500 dark:text-gray-400">
          Selected zone: {selectedZone.name} · LKR{' '}
          {selectedZone.deliveryAmount.toFixed(2)}
        </p>
      ) : null}

      <Modal
        isOpen={zoneModalOpen}
        onClose={() => setZoneModalOpen(false)}
        className="w-full max-w-md p-5 sm:p-6"
      >
        <form
          className="space-y-4"
          onSubmit={(event) => void handleSaveZone(event)}
        >
          <div>
            <h3 className="text-lg font-semibold text-gray-800 dark:text-white/90">
              {editingZoneId ? 'Edit zone' : 'Name this zone'}
            </h3>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              Set the display name and delivery fee for this area.
            </p>
          </div>
          <div>
            <Label>Zone name</Label>
            <Input
              type="text"
              value={zoneName}
              onChange={(event) => setZoneName(event.target.value)}
              placeholder="e.g. Inner Jaffna"
            />
          </div>
          <div>
            <Label>Delivery amount (LKR)</Label>
            <Input
              type="text"
              inputMode="decimal"
              value={zoneAmount}
              onChange={(event) => {
                const next = event.target.value;
                if (next === '' || DECIMAL_INPUT_RE.test(next))
                  setZoneAmount(next);
              }}
              placeholder="200.00"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setZoneModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={savingZone}>
              {savingZone ? 'Saving...' : 'Save zone'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
