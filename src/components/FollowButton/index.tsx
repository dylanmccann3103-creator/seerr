import Button from '@app/components/Common/Button';
import useSettings from '@app/hooks/useSettings';
import useToasts from '@app/hooks/useToasts';
import { Permission, useUser } from '@app/hooks/useUser';
import defineMessages from '@app/utils/defineMessages';
import axios from 'axios';
import { useState } from 'react';
import { useIntl } from 'react-intl';
import useSWR from 'swr';

const messages = defineMessages('components.FollowButton', {
  follow: 'Follow (new scenes only)',
  followall: 'Download everything',
  onlynew: 'Only new scenes',
  unfollow: 'Unfollow',
  syncing: 'Whisparr is adding the scenes…',
  status:
    '{following, select, true {Following} other {Not following}} · {downloaded} of {total} downloaded · {wanted} wanted',
  confirmall:
    'Download about {count} scenes, roughly {size} GB? Free space: {free} GB.',
  nospace: 'Not enough disk space: about {size} GB needed, {free} GB free.',
  pick: 'Who do you mean?',
  notfound: 'Not found on StashDB, so Whisparr cannot follow this one.',
  error: 'Following failed: {reason}',
});

interface State {
  foreignId: string;
  following: boolean;
  syncing: boolean;
  total: number;
  downloaded: number;
  wanted: number;
  bytesPerScene: number;
  freeBytes?: number;
}

interface Lookup {
  match: State | null;
  candidates: {
    foreignId: string;
    name: string;
    detail?: string;
    image?: string;
  }[];
}

interface FollowButtonProps {
  kind: 'performer' | 'studio';
  name: string;
  tpdbId?: string;
}

const gb = (bytes: number) => Math.round(bytes / 1e9);

const FollowButton = ({ kind, name, tpdbId }: FollowButtonProps) => {
  const intl = useIntl();
  const { addToast } = useToasts();
  const { hasPermission } = useUser();
  const settings = useSettings();
  const [picked, setPicked] = useState<string>();
  const allowed =
    hasPermission(Permission.MANAGE_REQUESTS) && !!settings.currentSettings;

  const { data: lookup, error } = useSWR<Lookup>(
    allowed
      ? `/api/v1/follow/${kind}?name=${encodeURIComponent(name)}${
          tpdbId ? `&tpdbId=${encodeURIComponent(tpdbId)}` : ''
        }`
      : null,
    { revalidateOnFocus: false }
  );
  const foreignId = picked ?? lookup?.match?.foreignId;
  const url = foreignId ? `/api/v1/follow/${kind}/${foreignId}` : null;
  const { data: state, mutate } = useSWR<State>(allowed ? url : null, {
    refreshInterval: (s) => (s?.syncing ? 5000 : 0),
  });

  // Errors here mean Whisparr is not on v3: show nothing rather than noise.
  if (!allowed || error || !lookup) return null;

  const send = async (request: () => Promise<{ data: State }>) => {
    try {
      mutate((await request()).data, false);
    } catch (e) {
      addToast(
        intl.formatMessage(messages.error, {
          reason: e.response?.data?.message ?? e.message,
        }),
        { appearance: 'error', autoDismiss: true }
      );
    }
  };
  const follow = (mode: 'new' | 'all') =>
    send(() => axios.post<State>(url as string, { mode }));

  const followAll = () => {
    if (!state) return;
    // Before the first follow Whisparr knows no scenes yet, so there is
    // nothing to estimate: follow first, then download everything.
    const count = state.total - state.downloaded;
    const size = gb(count * state.bytesPerScene);
    const free = gb(state.freeBytes ?? 0);
    if (state.freeBytes !== undefined && size > free) {
      addToast(intl.formatMessage(messages.nospace, { size, free }), {
        appearance: 'error',
        autoDismiss: true,
      });
    } else if (
      window.confirm(
        intl.formatMessage(messages.confirmall, { count, size, free })
      )
    ) {
      follow('all');
    }
  };

  if (!foreignId) {
    return (
      <div className="my-3 text-sm text-gray-300">
        {lookup.candidates.length === 0 ? (
          intl.formatMessage(messages.notfound)
        ) : (
          <>
            <div className="mb-2">{intl.formatMessage(messages.pick)}</div>
            <div className="flex gap-2 overflow-x-auto pb-2">
              {lookup.candidates.map((c) => (
                <button
                  key={c.foreignId}
                  type="button"
                  className="flex shrink-0 items-center gap-2 rounded-full border border-gray-600 bg-gray-800 py-1 pl-1 pr-3 hover:border-indigo-500"
                  onClick={() => setPicked(c.foreignId)}
                >
                  {c.image && (
                    // StashDB pictures are not on the image proxy's list.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={c.image}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="h-8 w-8 rounded-full object-cover"
                    />
                  )}
                  {[c.name, c.detail].filter(Boolean).join(' · ')}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    );
  }

  if (!state) return null;

  return (
    <div className="my-3 flex flex-col items-center gap-2 lg:items-start">
      <div className="flex flex-wrap justify-center gap-2">
        {!state.following ? (
          <Button buttonType="primary" onClick={() => follow('new')}>
            {intl.formatMessage(messages.follow)}
          </Button>
        ) : (
          <>
            <Button disabled={state.syncing} onClick={() => follow('new')}>
              {intl.formatMessage(messages.onlynew)}
            </Button>
            <Button disabled={state.syncing} onClick={followAll}>
              {intl.formatMessage(messages.followall)}
            </Button>
            <Button
              disabled={state.syncing}
              onClick={() => send(() => axios.delete<State>(url as string))}
            >
              {intl.formatMessage(messages.unfollow)}
            </Button>
          </>
        )}
      </div>
      <div className="text-xs text-gray-400">
        {state.syncing
          ? intl.formatMessage(messages.syncing)
          : intl.formatMessage(messages.status, {
              following: String(state.following),
              downloaded: state.downloaded,
              total: state.total,
              wanted: state.wanted,
            })}
      </div>
    </div>
  );
};

export default FollowButton;
