import { createElement } from 'react';
import { render } from '@testing-library/react-native';
import { formatManilaDate, formatManilaHumanDateTime } from '../../shared/dept-org';
import { classifyCheckInStatus } from '../../shared/attendance-engine';
import { defaultEventWindow } from '../../src/utils/eventTime';
import { OfficerQrScannerView } from '../../src/components/OfficerQrScannerView';
import { EventsAndAttendanceView } from '../../src/components/EventsAndAttendanceView';
import type { Organization } from '../../shared/core-schema';
import type { LocalAttendanceScanRow } from '../../src/services/offlineAttendanceDb';

const EVENT_ID = '11111111-1111-4111-8111-111111111111';
const ORG_ID = '22222222-2222-4222-8222-222222222222';
const OFFICER_ID = '33333333-3333-4333-8333-333333333333';
const STUDENT_ID = '44444444-4444-4444-8444-444444444444';
const SCAN_ID = '55555555-5555-4555-8555-555555555555';

const SAMPLE_ORG: Organization = {
  id: ORG_ID,
  parent_org_id: null,
  name: 'CCS Student Council',
  details: 'Department council',
  logo_url: null,
  cover_url: null,
  created_at: '2026-11-01T00:00:00.000Z',
  deleted_at: null,
};

describe('formatManilaHumanDateTime', () => {
  it('formats UTC ISO timestamps in Philippine Time (UTC+8) in human-readable form', () => {
    expect(formatManilaHumanDateTime('2026-12-15T18:05:30.840Z')).toBe(
      'Dec. 16, 2026 at 2:05 AM'
    );
    expect(formatManilaHumanDateTime('2026-12-15T16:00:00.000Z')).toBe(
      'Dec. 16, 2026 at 12:00 AM'
    );
    expect(formatManilaHumanDateTime('2026-05-05T04:00:00.000Z')).toBe(
      'May 5, 2026 at 12:00 PM'
    );
    expect(formatManilaHumanDateTime('2026-01-01T15:59:00.000Z')).toBe(
      'Jan. 1, 2026 at 11:59 PM'
    );
    expect(formatManilaHumanDateTime('not-a-date')).toBe('not-a-date');
  });

  it('classifies a 2:04 AM PHT scan for a 2:00 AM PHT event as present', () => {
    const status = classifyCheckInStatus(
      {
        startsAt: '2026-12-16T02:00:00+08:00',
        onTimeGraceMins: 15,
        lateWindowMins: 30,
      },
      '2026-12-15T18:04:00.000Z'
    );
    expect(status).toBe('present');
  });
});

describe('OfficerQrScannerView human-readable Manila timestamps', () => {
  it('renders Adjusted Time and recent scan timestamps in human-readable PHT instead of raw ISO', async () => {
    const adjustedIso = '2026-12-15T18:05:30.840Z';
    const scanRow: LocalAttendanceScanRow = {
      clientScanId: SCAN_ID,
      eventId: EVENT_ID,
      studentProfileId: STUDENT_ID,
      qrToken: `v1.${STUDENT_ID}.0123456789abcdef01234567`,
      adjustedScannedAt: adjustedIso,
      clockOffsetMs: 0,
      scanKind: 'check_in',
      provisionalStatus: 'present',
      verifiedOffline: true,
      displayName: 'Student A',
      syncState: 'pending',
      rejectionReason: null,
      rejectionMessage: null,
      createdAt: adjustedIso,
      syncedAt: null,
    };

    const view = await render(
      createElement(OfficerQrScannerView, {
        event: null,
        eventId: EVENT_ID,
        cache: null,
        rosterCount: 1,
        pendingCount: 1,
        scans: [scanRow],
        lastScanResult: {
          decision: {
            outcome: 'accepted_check_in',
            profileId: STUDENT_ID,
            displayName: 'Student A',
            status: 'present',
            verifiedOffline: true,
            adjustedScannedAt: adjustedIso,
          },
          queuedScan: scanRow,
          pendingCount: 1,
        },
        lastSyncSummary: null,
        busy: false,
        errorMessage: null,
        onBack: jest.fn(),
        onBootstrap: jest.fn(),
        onScan: jest.fn(),
        onSyncPending: jest.fn(),
      })
    );

    expect(
      view.getByText('Adjusted Time: Dec. 16, 2026 at 2:05 AM')
    ).toBeTruthy();
    expect(
      view.getByText('PENDING · Dec. 16, 2026 at 2:05 AM')
    ).toBeTruthy();
    expect(view.queryByText(/2026-12-15T18:05:30\.840Z/)).toBeNull();
  });
});

describe('EventFormView Manila-today default schedule', () => {
  it('initializes new event start/end dates from defaultEventWindow instead of a hardcoded date', async () => {
    const fixedNowMs = Date.parse('2026-12-16T02:30:00.000Z');
    const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(fixedNowMs);
    try {
      const window = defaultEventWindow(fixedNowMs);
      const expectedStartDate = formatManilaDate(window.startsAt);
      const expectedEndDate = formatManilaDate(window.endsAt);

      const view = await render(
        createElement(EventsAndAttendanceView, {
          view: { kind: 'create' },
          events: [],
          organizations: [SAMPLE_ORG],
          actor: {
            profileId: OFFICER_ID,
            role: 'officer',
            memberships: [
              {
                organization_id: ORG_ID,
                role: 'officer',
                status: 'approved',
              },
            ],
          },
          loading: false,
          mutating: false,
          errorMessage: null,
          actionMessage: null,
          attendanceRecords: [],
          attendanceLoading: false,
          onNavigate: jest.fn(),
          onRegisterEvent: jest.fn(),
          onCancelRegistration: jest.fn(),
          onCreateEvent: jest.fn(),
          onUpdateEvent: jest.fn(),
          onFinalizeAutoCheckout: jest.fn(),
        })
      );

      expect(
        view.getByTestId('event-form-starts-date').props.accessibilityLabel
      ).toBe(`Set start date, currently ${expectedStartDate}`);
      expect(
        view.getByTestId('event-form-ends-date').props.accessibilityLabel
      ).toBe(`Set end date, currently ${expectedEndDate}`);
    } finally {
      nowSpy.mockRestore();
    }
  });
});
