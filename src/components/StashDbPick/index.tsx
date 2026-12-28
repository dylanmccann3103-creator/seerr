import Button from '@app/components/Common/Button';
import useToasts from '@app/hooks/useToasts';
import { Permission, useUser } from '@app/hooks/useUser';
import defineMessages from '@app/utils/defineMessages';
import { MediaRequestStatus } from '@server/constants/media';
import axios from 'axios';
import { useState } from 'react';
import { useIntl } from 'react-intl';
import useSWR from 'swr';

const messages = defineMessages('components.StashDbPick', {
  find: 'Find it on StashDB',
  pick: 'Tap the scene you meant',
  none: 'StashDB has nothing like this scene.',
  sent: 'Sent to Whisparr.',
  failed: 'Sending failed: {reason}',
});

interface Candidate {
  id: string;
  title?: string;
  studio?: string;
  date?: string;
  image?: string;
}

const StashDbPick = ({
  requestId,
  onSent,
}: {
  requestId: number;
  onSent: () => void;
}) => {
  const intl = useIntl();
  const { addToast } = useToasts();
  const { hasPermission } = useUser();
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const url = `/api/v1/request/${requestId}/stashdb`;
  const { data, error } = useSWR<Candidate[]>(open ? url : null, {
    revalidateOnFocus: false,
  });

  if (!hasPermission(Permission.MANAGE_REQUESTS)) return null;

  const send = async (stashId: string) => {
    setSending(true);
    try {
      const result = await axios.post<{
        status: MediaRequestStatus;
        failureReason?: string;
      }>(url, { stashId });
      if (result.data.status === MediaRequestStatus.FAILED) {
        throw new Error(result.data.failureReason);
      }
      addToast(intl.formatMessage(messages.sent), {
        appearance: 'success',
        autoDismiss: true,
      });
      onSent();
    } catch (e) {
      addToast(
        intl.formatMessage(messages.failed, {
          reason: e.response?.data?.message ?? e.message,
        }),
        { appearance: 'error', autoDismiss: true }
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="my-3 text-sm text-gray-300">
      {!open ? (
        <Button buttonType="primary" onClick={() => setOpen(true)}>
          {intl.formatMessage(messages.find)}
        </Button>
      ) : error ? (
        intl.formatMessage(messages.failed, {
          reason: error.response?.data?.message ?? error.message,
        })
      ) : !data ? (
        '…'
      ) : data.length === 0 ? (
        intl.formatMessage(messages.none)
      ) : (
        <>
          <div className="mb-2">{intl.formatMessage(messages.pick)}</div>
          <ul className="space-y-2">
            {data.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  disabled={sending}
                  className="flex w-full items-center gap-3 rounded-md border border-gray-600 bg-gray-800 p-2 text-left hover:border-indigo-500 disabled:opacity-50"
                  onClick={() => send(c.id)}
                >
                  {c.image && (
                    // StashDB pictures are not on the image proxy's list.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={c.image}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="h-14 w-24 shrink-0 rounded object-cover"
                    />
                  )}
                  <span>
                    <span className="block text-white">{c.title}</span>
                    {[c.studio, c.date].filter(Boolean).join(' · ')}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
};

export default StashDbPick;
