import { createElement } from 'react';
import { act } from '@testing-library/react-native';
import type { Form } from '../../shared/forms';
import type { FormsSupabaseClient } from '../../src/services/forms';
import { useOrgMembershipForms } from '../../src/hooks/useOrgMembershipForms';
import {
  createTrackedQueryClient,
  renderWithQueryClient,
} from './query-test-utils';

const ORG_ID = '77777777-7777-4777-8777-777777777771';
const PROFILE_ID = '55555555-5555-4555-8555-555555555551';

const CACHED_FORM: Form = {
  id: '88888888-8888-4888-8888-888888888888',
  organization_id: ORG_ID,
  event_id: null,
  form_type: 'membership',
  title: 'Dev Society Membership',
  schema_json: {
    fields: [
      {
        id: 'q1',
        type: 'short_text',
        label: 'Student number',
        required: true,
      },
    ],
  },
  is_active: true,
  created_at: '2026-11-20T00:00:00.000Z',
  updated_at: '2026-11-25T00:00:00.000Z',
  deleted_at: null,
} as unknown as Form;

function failingFormsClient(): FormsSupabaseClient {
  const failure = Promise.resolve({
    data: null,
    error: { message: 'Membership forms RPC unreachable.' },
  });
  const chain = {
    select: () => chain,
    eq: () => chain,
    is: () => chain,
    order: () => chain,
    limit: () => failure,
    maybeSingle: () => failure,
  };
  return {
    rpc: () => failure,
    from: () => chain,
  } as unknown as FormsSupabaseClient;
}

describe('org membership forms cached reads (spec-09)', () => {
  it('keeps the rendered form visible with a retry path when a reload fails', async () => {
    const client = createTrackedQueryClient();
    client.setQueryData(['membership-form', ORG_ID, true], CACHED_FORM);

    const formsClient = failingFormsClient();
    let hookApi!: ReturnType<typeof useOrgMembershipForms>;
    function Harness() {
      hookApi = useOrgMembershipForms({
        client: formsClient,
        organizationId: ORG_ID,
        profileId: PROFILE_ID,
        canManage: true,
      });
      return null;
    }

    await act(async () => {
      await renderWithQueryClient(createElement(Harness), client);
      await Promise.resolve();
    });

    // Cached-first: the form renders from the persisted query cache even
    // though the live refetch fails.
    expect(hookApi.form).toEqual(CACHED_FORM);

    await act(async () => {
      await hookApi.reload();
    });

    // Refetch failure keeps cached content and surfaces a recoverable error;
    // reload remains callable as the retry affordance.
    expect(hookApi.form).toEqual(CACHED_FORM);
    expect(hookApi.errorMessage).toContain('Membership forms RPC unreachable.');
    expect(typeof hookApi.reload).toBe('function');
  });
});
